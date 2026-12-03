# Run: bundle exec ruby -Itest test/fame_test.rb  (no Rails boot; the last test runs real node when it is on PATH)
require "minitest/autorun"
require "tmpdir"
require "open3"
require_relative "../app/models/fame"

class FameTest < Minitest::Test
  NOW = Time.utc(2026, 12, 3, 12).to_i
  TODAY = "2026-12-03"

  def fame(runner = ->(_, _) { %({"score":1200,"line":"Won · 1:00 · 0 kills"}) }, **kw)
    Fame.new(path: ":memory:", clock: -> { NOW }, runner:, **kw)
  end

  def body(i: "ABC", date: TODAY, score: 999_999, replay: "1xyz") = JSON.generate(date:, initials: i, score:, replay:)

  def test_stores_the_server_score_never_the_client_one
    seen = nil
    f = fame(->(input, _) { seen = JSON.parse(input); %({"score":1200,"line":"ok"}) })
    status, json, rule = f.submit("1.1.1.1", body(score: 999_999))
    assert_equal [ 200, nil ], [ status, rule ]
    assert_equal 1200, json[:score]
    assert_equal 1, json[:rank]
    assert_equal({ "date" => TODAY, "replay" => "1xyz", "max" => Fame::MAX_TICKS }, seen)
    assert_equal [ { i: "ABC", s: 1200, l: "ok" } ], f.board(TODAY)
  end

  def test_one_entry_per_initials_and_day_best_kept
    scores = [ 500, 900, 300 ]
    f = fame(->(_, _) { %({"score":#{scores.shift},"line":"x"}) })
    3.times { |k| f.submit("10.0.0.#{k}", body) }
    assert_equal [ 900 ], f.board(TODAY).map { _1[:s] }
  end

  def test_top_is_capped_and_sorted
    n = 0
    f = fame(->(_, _) { %({"score":#{n += 1},"line":"x"}) })
    (Fame::TOP + 5).times { |k| f.submit("10.0.#{k / 200}.#{k % 200}", body(i: format("%03d", k))) }
    top = f.board(TODAY)
    assert_equal Fame::TOP, top.size
    assert_equal Fame::TOP + 5, top.first[:s]
    assert_equal top.map { _1[:s] }.sort.reverse, top.map { _1[:s] }
  end

  def test_only_today_or_yesterday_and_strict_initials
    f = fame
    [ body(date: "2026-12-01"), body(date: "2026-12-04"), body(i: "ab1"), body(i: "ABCD"), body(i: "A<B"), "nope", "[]" ].each do |b|
      assert_equal "fame/bad", f.submit("2.2.2.2", b)[2], b
      f.instance_variable_get(:@windows).clear
    end
    assert_equal 200, f.submit("2.2.2.2", body(date: "2026-12-02", i: "A.9"))[0]
  end

  def test_size_rate_and_verification_refusals
    f = fame(->(_, _) { %({"error":"mismatch"}) })
    assert_equal [ 413, "fame/size" ], f.submit("3.3.3.3", "x" * (Fame::MAX_BODY + 1)).values_at(0, 2)
    assert_equal [ 422, "fame/check" ], f.submit("3.3.3.3", body).values_at(0, 2)
    (Fame::POST_LIMIT - 2).times { f.submit("3.3.3.3", body) }
    assert_equal [ 429, "fame/rate" ], f.submit("3.3.3.3", body).values_at(0, 2)
    assert_equal "fame/check", f.submit("3.3.3.4", body)[2]
    assert_equal [], f.board(TODAY)
  end

  def test_timeout_and_burst_are_refused_not_queued
    assert_equal [ 503, "fame/time" ], fame(->(_, _) { nil }).submit("4.4.4.4", body).values_at(0, 2)
    gate = Queue.new
    f = fame(->(_, _) { gate.pop; %({"score":1,"line":"x"}) })
    t = Thread.new { f.submit("5.5.5.5", body) }
    Thread.pass until f.instance_variable_get(:@busy).locked?
    assert_equal [ 503, "fame/busy" ], f.submit("5.5.5.6", body(i: "XYZ")).values_at(0, 2)
    gate << 1
    assert_equal 200, t.value[0]
  end

  def test_entries_survive_a_restart
    Dir.mktmpdir do |dir|
      path = File.join(dir, "stats.sqlite3")
      Fame.new(path:, clock: -> { NOW }, runner: ->(_, _) { %({"score":7,"line":"x"}) }).submit("6.6.6.6", body)
      assert_equal 7, Fame.new(path:, clock: -> { NOW }).board(TODAY).first[:s]
    end
  end

  def test_a_hung_child_is_killed_at_the_deadline
    Dir.mktmpdir do |dir|
      fake = File.join(dir, "node")
      File.write(fake, "#!/bin/sh\nexec sleep 30\n")
      File.chmod(0o755, fake)
      ENV["FAME_NODE"] = fake
      t = Process.clock_gettime(Process::CLOCK_MONOTONIC)
      assert_nil Fame.node("{}", 0.2)
      assert_operator Process.clock_gettime(Process::CLOCK_MONOTONIC) - t, :<, 1
    ensure
      ENV.delete("FAME_NODE")
    end
  end

  # Records a real Daily for TODAY in node, then checks it through the real sandboxed verifier.
  def test_real_node_verifies_a_real_replay
    skip "node not on PATH" unless system("node", "--version", out: File::NULL, err: File::NULL)
    js = <<~JS
      import { newGame } from "./public/game/sim.js";
      import { botInput } from "./public/game/ai.js";
      import { createRecorder, pack, award } from "./public/game/replay.js";
      import { specOf, botRandOf } from "./public/game/daily.js";
      const key = "#{TODAY}", spec = specOf(key), rec = createRecorder({ k: "daily", n: spec.n, hm: 1, w: spec.win, lv: spec.level, st: null, dl: key, fg: spec.fighter.id, ts: 1 });
      const mem = {}, scores = new Array(spec.n).fill(0); let s, i = 0, over = false;
      while (!over) {
        s = newGame(spec.n, spec.seed(i), spec.opts); s.cfg.theme = spec.theme; rec.begin(s, spec.seed(i), spec.opts, spec.theme, []);
        const rand = botRandOf(key, i);
        while (!s.done) { const inp = { 0: { dx: (s.tick >> 5) & 1 ? 1 : -1, dy: 0 } }; for (let p = 1; p < s.players.length; p++) inp[p] = botInput(s, p, mem, rand, spec.level); rec.step(s, inp); }
        rec.end(s); if (s.survival) over = true; else { award(scores, s); over = scores.some((v) => v >= spec.win); } i++;
      }
      process.stdout.write(await pack(rec.finish({ nm: ["ME"], rs: "" })));
    JS
    replay, st = Open3.capture2("node", "--input-type=module", "-e", js, chdir: Fame::ROOT)
    assert st.success?
    f = Fame.new(path: ":memory:", clock: -> { NOW })
    status, json = f.submit("7.7.7.7", body(replay:, score: 999_999))
    assert_equal 200, status, json.inspect
    refute_equal 999_999, json[:score]
    assert_operator json[:score], :>=, 0
    tampered = replay.sub(/.\z/) { |c| c == "A" ? "B" : "A" }
    assert_equal "fame/check", f.submit("7.7.7.8", body(i: "TMP", replay: tampered))[2]
    assert_equal [ "ABC" ], f.board(TODAY).map { _1[:i] }
  end
end

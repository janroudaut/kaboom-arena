require "sqlite3"
require "json"
require "date"

# World board of the Daily: top TOP per UTC day in the Stats SQLite file (STATS_DB; in memory when unset).
# Scores come only from `bin/verify-daily.mjs` re-simulating the submitted replay; the client's number is ignored.
# Plain Ruby, tested alone (test/fame_test.rb). No IP is ever stored: rate windows live in memory only.
class Fame
  TOP = 100
  KEEP_DAYS = 30
  MAX_BODY = 150_000 # replay text <= 140 000 chars (replay.js MAX_FRAGMENT * 2) plus the JSON envelope
  MAX_TICKS = 18_000 # 5 min of play: what FAME_TIMEOUT covers at --cpus 0.5 (~5k ticks/s on survival); refused before simulating
  INITIALS = /\A[A-Z0-9.]{3}\z/
  POST_LIMIT = 6 # per IP and POST_SPAN seconds
  POST_SPAN = 600
  READ_LIMIT = 60 # per IP and minute
  ROOT = File.expand_path("../..", __dir__)
  SCRIPT = File.join(ROOT, "bin/verify-daily.mjs")
  GAME = File.join(ROOT, "public/game")

  def self.enabled? = ENV["FAME"] != "0"

  def initialize(path: ENV.fetch("STATS_DB", ":memory:"), clock: -> { Time.now.to_i }, runner: Fame.method(:node), timeout: Float(ENV.fetch("FAME_TIMEOUT", "4")))
    @clock, @runner, @timeout = clock, runner, timeout
    @lock, @busy, @rate_lock = Mutex.new, Mutex.new, Mutex.new
    @windows = {}
    @db = SQLite3::Database.new(path)
    @db.busy_timeout = 1000
    @db.execute("pragma journal_mode = wal") unless path == ":memory:"
    @db.execute("create table if not exists fame (d text not null, i text not null, s integer not null, l text not null, t integer not null, primary key (d, i))")
  end

  def today = Time.at(@clock.call).utc.to_date
  def valid_date?(d) = d.is_a?(String) && [ today, today - 1 ].map(&:iso8601).include?(d)

  def board(date)
    rows = @lock.synchronize { @db.execute("select i, s, l from fame where d = ? order by s desc, t asc limit ?", [ date, TOP ]) }
    rows.map { |i, s, l| { i:, s:, l: } }
  rescue SQLite3::Exception
    []
  end

  # true when this IP may go on; one window per (ip, kind), dropped when the table grows (fail open, bounded memory).
  def allow?(ip, kind, limit, span)
    now = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    @rate_lock.synchronize do
      @windows.clear if @windows.size > 5000
      w = @windows[[ ip, kind ]]
      w = @windows[[ ip, kind ]] = [ now, 0 ] if w.nil? || now - w[0] >= span
      (w[1] += 1) <= limit
    end
  end

  # => [http status, json body, refusal rule or nil]
  def submit(ip, body)
    return [ 429, { error: "rate" }, "fame/rate" ] unless allow?(ip, :post, POST_LIMIT, POST_SPAN)
    return [ 413, { error: "size" }, "fame/size" ] if body.nil? || body.bytesize > MAX_BODY

    req = JSON.parse(body) rescue nil
    date, initials, replay = req.values_at("date", "initials", "replay") if req.is_a?(Hash)
    return [ 422, { error: "bad" }, "fame/bad" ] unless valid_date?(date) && initials.is_a?(String) && INITIALS.match?(initials) && replay.is_a?(String)
    return [ 503, { error: "busy" }, "fame/busy" ] unless @busy.try_lock

    begin
      out = @runner.call(JSON.generate(date:, replay:, max: MAX_TICKS), @timeout)
    ensure
      @busy.unlock
    end
    res = out && (JSON.parse(out) rescue nil)
    return [ 503, { error: "time" }, "fame/time" ] if res.nil?
    return [ 422, { error: res["error"].to_s[0, 20] }, "fame/check" ] unless res["score"].is_a?(Integer) && res["score"] >= 0

    score, line = res["score"], res["line"].to_s[0, 60]
    @lock.synchronize do
      @db.execute("insert into fame values (?, ?, ?, ?, ?) on conflict (d, i) do update set s = excluded.s, l = excluded.l, t = excluded.t where excluded.s > fame.s",
                  [ date, initials, score, line, @clock.call ])
      @db.execute("delete from fame where d = ? and rowid not in (select rowid from fame where d = ? order by s desc, t asc limit ?)", [ date, date, TOP ])
      @db.execute("delete from fame where d < ?", [ (today - KEEP_DAYS).iso8601 ])
      best = @db.get_first_value("select s from fame where d = ? and i = ?", [ date, initials ])
      rank = best && @db.get_first_value("select count(*) from fame where d = ? and s > ?", [ date, best ]) + 1
      [ 200, { score:, line:, best:, rank: }, nil ]
    end
  rescue SQLite3::Exception => e
    warn "fame: #{e.message}"
    [ 500, { error: "store" }, nil ]
  end

  # One short-lived node per check, at the lowest CPU priority so the relay keeps its share: no network, no child process, no worker, no fs write, read-only access to the game
  # modules, 64 MB heap, empty environment, killed with its process group at the deadline. nil on timeout or crash.
  def self.node(input, timeout)
    in_r, in_w = IO.pipe
    out_r, out_w = IO.pipe
    pid = Process.spawn({ "PATH" => ENV.fetch("PATH", "/usr/local/bin:/usr/bin:/bin") },
                        "nice", "-n", "19", ENV.fetch("FAME_NODE", "node"), "--permission", "--allow-fs-read=#{GAME}/", "--allow-fs-read=#{SCRIPT}",
                        "--max-old-space-size=64", "--disallow-code-generation-from-strings", SCRIPT,
                        in: in_r, out: out_w, err: File::NULL, unsetenv_others: true, pgroup: true, chdir: ROOT)
    in_r.close
    out_w.close
    writer = Thread.new do
      in_w.write(input)
    rescue IOError, SystemCallError
      nil
    ensure
      in_w.close unless in_w.closed?
    end
    out = +""
    deadline = Process.clock_gettime(Process::CLOCK_MONOTONIC) + timeout
    loop do
      left = deadline - Process.clock_gettime(Process::CLOCK_MONOTONIC)
      return nil if left <= 0 || !IO.select([ out_r ], nil, nil, left)

      chunk = out_r.read_nonblock(4096, exception: false)
      break if chunk.nil?
      next if chunk == :wait_readable

      out << chunk
      return nil if out.bytesize > 4096
    end
    out
  rescue SystemCallError
    nil
  ensure
    if pid
      Process.kill(:KILL, -pid) rescue nil
      Process.wait(pid) rescue nil
    end
    writer&.kill&.join
    out_r&.close
    in_w&.close unless in_w&.closed?
  end

  LIVE = new
end

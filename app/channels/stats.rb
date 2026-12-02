require "sqlite3"

# Counters kept per hour in SQLite (peaks under hour -1). Set STATS_DB to a file path to keep them across deploys;
# unset, the database lives in memory and resets on restart. Plain Ruby, tested alone.
# A broken database never breaks the relay: errors are swallowed and the counter is lost.
class Stats
  HOURS = 48

  def initialize(path: ENV.fetch("STATS_DB", ":memory:"), clock: -> { Time.now.to_i })
    @clock = clock
    @lock = Mutex.new
    @db = SQLite3::Database.new(path)
    @db.busy_timeout = 1000
    @db.execute("pragma journal_mode = wal") unless path == ":memory:"
    @db.execute("create table if not exists counts (k text not null, h integer not null, n integer not null, primary key (k, h))")
  end

  def bump(key)
    write("insert into counts values (?, ?, 1) on conflict (k, h) do update set n = n + 1", key, hour)
  end

  def peak(key, value)
    write("insert into counts values (?, -1, ?) on conflict (k, h) do update set n = max(n, excluded.n)", key, value)
  end

  # All-time totals and the last HOURS hours, oldest first (empty hours included).
  def report
    @lock.synchronize do
      h = hour
      totals = @db.execute("select k, case when min(h) < 0 then max(n) else sum(n) end from counts group by k").to_h
      rows = @db.execute("select h, k, n from counts where h > ?", [ h - HOURS * 3600 ])
      by_hour = rows.each_with_object(Hash.new { |x, y| x[y] = {} }) { |(t, k, n), acc| acc[t][k] = n }
      { totals:, hourly: (HOURS - 1).downto(0).map { |i| [ h - i * 3600, by_hour.fetch(h - i * 3600, {}) ] } }
    end
  rescue SQLite3::Exception
    { totals: {}, hourly: [] }
  end

  private

  def hour = @clock.call / 3600 * 3600

  def write(sql, *args)
    @lock.synchronize { @db.execute(sql, args) }
  rescue SQLite3::Exception => e
    warn "stats: #{e.message}"
  end

  LIVE = new
end

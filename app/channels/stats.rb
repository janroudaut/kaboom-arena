# Counters since boot plus hourly buckets. Plain Ruby so it can be unit tested alone.
# ponytail: in memory only (no DB, no volume), resets on each deploy; persist hourly rows if history matters.
class Stats
  HOURS = 48

  def initialize(clock: -> { Time.now.to_i })
    @clock = clock
    @boot = clock.call
    @lock = Mutex.new
    @totals = Hash.new(0)
    @hours = {}
  end

  def bump(key)
    @lock.synchronize do
      @totals[key] += 1
      h = hour
      (@hours[h] ||= Hash.new(0))[key] += 1
      @hours.delete_if { |k, _| k <= h - HOURS * 3600 }
    end
  end

  def peak(key, value)
    @lock.synchronize { @totals[key] = value if value > @totals[key] }
  end

  # Oldest hour first; hours with no activity are present and empty.
  def report
    @lock.synchronize do
      h = hour
      { since: @boot, totals: @totals.dup,
        hourly: (HOURS - 1).downto(0).map { |i| [ h - i * 3600, (@hours[h - i * 3600] || {}).dup ] } }
    end
  end

  private

  def hour = @clock.call / 3600 * 3600

  LIVE = new
end

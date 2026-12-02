# Run: ruby -Itest test/stats_test.rb  (plain Ruby, no Rails, no gems)
require "minitest/autorun"
require_relative "../app/channels/stats"

class StatsTest < Minitest::Test
  def setup
    @t = 10 * 3600 + 5
    @s = Stats.new(clock: -> { @t })
  end

  def test_totals_peaks_and_hourly_buckets
    2.times { @s.bump("rooms") }
    @s.peak("peak", 3)
    @s.peak("peak", 2)
    @t += 3600
    @s.bump("rooms")
    r = @s.report
    assert_equal 3, r[:totals]["rooms"]
    assert_equal 3, r[:totals]["peak"]
    assert_equal Stats::HOURS, r[:hourly].size
    assert_equal [ 2, 1 ], r[:hourly].last(2).map { |_, h| h["rooms"] }
  end

  def test_old_hours_are_dropped
    @s.bump("rooms")
    @t += Stats::HOURS * 3600
    @s.bump("rooms")
    assert_equal 1, @s.report[:hourly].sum { |_, h| h["rooms"].to_i }
    assert_equal 2, @s.report[:totals]["rooms"]
  end
end

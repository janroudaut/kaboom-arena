# Run: bundle exec ruby -Itest test/fame_endpoint_test.rb  (boots the app in test mode, node stubbed)
ENV["RAILS_ENV"] = "test"
ENV.delete("STATS_DB") # the tests wipe the fame table
require_relative "../config/environment"
require "rails/test_help"

class FameEndpointTest < ActionDispatch::IntegrationTest
  def setup
    @log = StringIO.new
    @was = Rails.logger
    Rails.logger = Logger.new(@log)
    Fame::LIVE.instance_variable_set(:@runner, ->(_, _) { %({"score":4321,"line":"Won · 1:00 · 1 kill"}) })
    Fame::LIVE.instance_variable_get(:@windows).clear
    Fame::LIVE.instance_variable_get(:@db).execute("delete from fame")
  end

  def teardown
    Rails.logger = @was
    ENV.delete("FAME")
  end

  def post_fame(**over)
    body = { date: Time.now.utc.to_date.iso8601, initials: "JAN", score: 99_999_999, replay: "1abc" }.merge(over)
    post "/fame", params: body.to_json, headers: { "CONTENT_TYPE" => "application/json" }
  end

  def test_submit_then_read_the_board
    post_fame
    assert_response :success
    assert_equal 4321, response.parsed_body["score"]
    get "/fame.json"
    assert_response :success
    assert_equal [ { "i" => "JAN", "s" => 4321, "l" => "Won · 1:00 · 1 kill" } ], response.parsed_body["top"]
    get "/fame.json", params: { date: "2001-01-01" }
    assert_equal [], response.parsed_body["top"]
  end

  def test_refusals_use_the_relay_log_line
    post_fame(initials: "no!")
    assert_response 422
    assert_match %r{kaboom refus=probe regle=fame/bad ip=127\.0\.0\.1 chemin=/fame}, @log.string
    post "/fame", params: "x" * (Fame::MAX_BODY + 10), headers: { "CONTENT_TYPE" => "application/json" }
    assert_response 413
    assert_match %r{refus=throttle regle=fame/size}, @log.string
    parsed = nil
    sub = ActiveSupport::Notifications.subscribe("process_action.action_controller") { |*, payload| parsed = payload }
    post "/fame", params: { date: "x", pad: "y" * Fame::MAX_BODY }.to_json, headers: { "CONTENT_TYPE" => "application/json" }
    ActiveSupport::Notifications.unsubscribe(sub)
    assert_response 413
    assert_nil parsed, "an oversized body must never reach a controller"
    get "/fame.json", params: { date: "<script>" }
    assert_response 422
  end

  def test_fame_off
    ENV["FAME"] = "0"
    get "/fame.json"
    assert_response :not_found
    post_fame
    assert_response :not_found
  end

  def test_stats_contract_unchanged
    post_fame(initials: "??")
    get "/stats.json"
    d = response.parsed_body
    assert d["live"].key?("playing") && d["live"].key?("players")
    assert d.key?("hourly") && d.key?("totals")
  end
end

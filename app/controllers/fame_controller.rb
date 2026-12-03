class FameController < ApplicationController
  before_action { head :not_found unless Fame.enabled? }

  def show
    ip = request.remote_ip.to_s
    unless Fame::LIVE.allow?(ip, :read, Fame::READ_LIMIT, 60)
      ApplicationCable::Connection.refuse("throttle", "fame/read", ip, "/fame")
      return render(json: { error: "rate" }, status: 429)
    end
    date = params[:date].to_s.presence || Fame::LIVE.today.iso8601
    return render(json: { error: "date" }, status: 422) unless date.match?(/\A\d{4}-\d\d-\d\d\z/)

    render json: { date:, top: Fame::LIVE.board(date) }
  end

  def create
    ip = request.remote_ip.to_s
    body = request.body.read(Fame::MAX_BODY + 1) # FameBodyLimit already refused a missing or oversized Content-Length
    status, json, rule = Fame::LIVE.submit(ip, body)
    if rule
      ApplicationCable::Connection.refuse(%w[fame/bad fame/check].include?(rule) ? "probe" : "throttle", rule, ip, "/fame")
    else
      Stats::LIVE.bump("daily submits") if status == 200
    end
    render json:, status:
  end
end

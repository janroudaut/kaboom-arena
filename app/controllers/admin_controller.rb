class AdminController < ApplicationController
  include ActionController::HttpAuthentication::Basic::ControllerMethods
  include ERB::Util

  before_action :guard

  def show
    data = { live: RoomChannel::REGISTRY.summary.merge(connections: ApplicationCable::Connection.open_count),
             **Stats::LIVE.report }
    return render(json: data) if request.format.json?

    render html: page(data).html_safe
  end

  private

  def guard
    pass = ENV["ADMIN_PASSWORD"].to_s
    return head(:not_found) if pass.empty?

    authenticate_or_request_with_http_basic("Kaboom admin") do |_, given|
      ActiveSupport::SecurityUtils.secure_compare(given, pass)
    end
  end

  def page(d)
    live, totals = d[:live], d[:totals]
    up = Time.now.to_i - d[:since]
    tiles = [ [ "Connections", live[:connections] ], [ "Rooms", live[:rooms] ], [ "Playing", live[:playing] ],
              [ "Public", live[:public] ], [ "Players", live[:players] ], [ "Spectators", live[:spectators] ] ]
    counters, refused = totals.sort.partition { |k, _| !k.start_with?("refused ") }
    key = "online matches"
    top = [ d[:hourly].map { |_, h| h[key].to_i }.max, 1 ].max
    bars = d[:hourly].map do |t, h|
      n = h[key].to_i
      %(<div class="bar#{" zero" if n.zero?}" style="height:#{(100.0 * n / top).round(1)}%" title="#{Time.at(t).utc.strftime("%d/%m %H:00")} UTC: #{n} matches, #{h["rooms"].to_i} rooms, #{h["connections"].to_i} connections"></div>)
    end
    <<~HTML
      <!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
      <meta name="robots" content="noindex"><title>Kaboom admin</title><style>
      :root { color-scheme: dark; --bg:#0e0e1a; --panel:#17172a; --line:#2a2a44; --fg:#f2f1ff; --mute:#a9a8c8; --acc:#ffd23c; }
      body { margin:0; background:var(--bg); color:var(--fg); font:15px/1.5 system-ui, sans-serif; }
      main { max-width:960px; margin:0 auto; padding:24px 16px 48px; }
      h1 { font-size:22px; margin:0 0 4px; } h2 { font-size:16px; margin:28px 0 10px; color:var(--mute); font-weight:600; }
      .sub { color:var(--mute); margin:0; } a { color:var(--acc); }
      .tiles { display:grid; grid-template-columns:repeat(auto-fit,minmax(130px,1fr)); gap:10px; }
      .tile, .box { background:var(--panel); border:1px solid var(--line); border-radius:10px; padding:12px 14px; }
      .tile b { display:block; font-size:28px; color:var(--acc); font-variant-numeric:tabular-nums; } .tile span { color:var(--mute); font-size:13px; }
      .chart { display:flex; align-items:flex-end; gap:2px; height:120px; }
      .bar { flex:1; min-height:2px; background:var(--acc); border-radius:2px 2px 0 0; } .bar.zero { background:var(--line); }
      .axis { display:flex; justify-content:space-between; color:var(--mute); font-size:12px; margin-top:6px; }
      table { width:100%; border-collapse:collapse; } td { padding:6px 0; border-bottom:1px solid var(--line); }
      td:last-child { text-align:right; font-variant-numeric:tabular-nums; } tr:last-child td { border-bottom:0; }
      .cols { display:grid; grid-template-columns:repeat(auto-fit,minmax(280px,1fr)); gap:10px; }
      </style></head><body><main>
      <h1>Kaboom Arena: online play</h1>
      <p class="sub">Up #{up / 86_400}d #{up % 86_400 / 3600}h #{up % 3600 / 60}m. Counters reset on each deploy. <a href="/admin">Refresh</a> · <a href="/admin.json">JSON</a></p>
      <h2>Right now</h2>
      <div class="tiles">#{tiles.map { |l, v| %(<div class="tile"><b>#{v.to_i}</b><span>#{l}</span></div>) }.join}</div>
      <p class="sub" style="margin-top:8px">Modes in open rooms: #{h(live[:modes].map { |m, n| "#{m} #{n}" }.join(", ").presence || "none")}</p>
      <h2>Online matches per hour, last #{Stats::HOURS} h (UTC)</h2>
      <div class="box"><div class="chart" role="img" aria-label="Online matches per hour">#{bars.join}</div>
      <div class="axis"><span>#{Stats::HOURS} h ago</span><span>now</span></div></div>
      <div class="cols">
      <div><h2>Since boot</h2><div class="box"><table>#{rows(counters)}</table></div></div>
      <div><h2>Relay refusals</h2><div class="box"><table>#{refused.empty? ? "<tr><td>None</td><td></td></tr>" : rows(refused.map { |k, v| [ k.delete_prefix("refused "), v ] })}</table></div></div>
      </div></main></body></html>
    HTML
  end

  def rows(pairs) = pairs.map { |k, v| "<tr><td>#{h(k)}</td><td>#{v.to_i}</td></tr>" }.join
end

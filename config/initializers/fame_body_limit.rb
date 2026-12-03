# Caps POST /fame before Rails parses the JSON body (params wrapping and request logging parse it ahead of the action).
class FameBodyLimit
  def initialize(app) = @app = app

  def call(env)
    return @app.call(env) unless env["PATH_INFO"] == "/fame" && env["REQUEST_METHOD"] == "POST"

    len = env["CONTENT_LENGTH"]
    return @app.call(env) if len&.match?(/\A\d+\z/) && len.to_i <= Fame::MAX_BODY

    ApplicationCable::Connection.refuse("throttle", "fame/size", ActionDispatch::Request.new(env).remote_ip, "/fame")
    [ 413, { "content-type" => "application/json" }, [ '{"error":"size"}' ] ]
  end
end

Rails.application.config.middleware.insert_after ActionDispatch::RemoteIp, FameBodyLimit

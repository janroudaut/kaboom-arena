Rails.application.routes.draw do
  # Define your application routes per the DSL in https://guides.rubyonrails.org/routing.html

  # Reveal health status on /up that returns 200 if the app boots with no exceptions, otherwise 500.
  # Can be used by load balancers and uptime monitors to verify that the app is live.
  get "up" => "rails/health#show", as: :rails_health_check
  get "tour" => redirect("/")
  get "stats" => "stats#show"
  get "fame" => "fame#show", defaults: { format: :json }
  post "fame" => "fame#create"
  get "m/:kind/:mode/:gfx" => ->(_env) { [204, {}, []] }

  # Defines the root path route ("/")
  # root "posts#index"
end

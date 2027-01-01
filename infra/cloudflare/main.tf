terraform {
  required_version = ">= 1.8"
  required_providers {
    # 5.30 is the first release seen to send a Durable Object migration only once.
    cloudflare = { source = "cloudflare/cloudflare", version = "~> 5.30" }
  }
  backend "local" {} # tofu.sh points it at the main checkout
}

# Auth: CLOUDFLARE_API_TOKEN, see .env.example.
provider "cloudflare" {}

# Cloudflare gives the secret only when the app is made, so the state is the one place that has it.
resource "cloudflare_calls_sfu_app" "online" {
  account_id = var.cloudflare_account_id
  name       = var.name

  lifecycle {
    prevent_destroy = true
    ignore_changes  = [app_id] # tofu.sh fills it in; a difference would replace the app
  }
}

resource "cloudflare_workers_script" "online" {
  account_id         = var.cloudflare_account_id
  script_name        = var.name
  main_module        = "index.js"
  content            = file("${path.module}/../../worker/dist/index.js") # built by `task worker:build`
  compatibility_date = "2026-12-01"

  observability = { enabled = true }

  # The provider cannot declare Durable Objects through `exports` yet. To add a class, add a step
  # under a new tag and leave v1 as it is.
  migrations = {
    new_tag = "v1"
    steps   = [{ new_sqlite_classes = ["Lobby", "Room"] }]
  }

  bindings = [
    { name = "LOBBY", type = "durable_object_namespace", class_name = "Lobby" },
    { name = "ROOMS", type = "durable_object_namespace", class_name = "Room" },
    { name = "CREATE_LIMIT", type = "ratelimit", namespace_id = "2027001", simple = { limit = 5, period = 60 } },
    { name = "JOIN_LIMIT", type = "ratelimit", namespace_id = "2027002", simple = { limit = 30, period = 60 } },
    { name = "MATCH_LIMIT", type = "ratelimit", namespace_id = "2027003", simple = { limit = 6, period = 60 } },
    { name = "ROOMS_OPEN", type = "plain_text", text = tostring(var.rooms_open) },
    { name = "ROOMS_PER_DAY", type = "plain_text", text = tostring(var.rooms_per_day) },
    { name = "ROOM_MINUTES", type = "plain_text", text = tostring(var.room_minutes) },
    { name = "MATCHES_BASE", type = "plain_text", text = tostring(var.matches_base) },
    { name = "ORIGINS", type = "plain_text", text = join(",", var.origins) },
    { name = "SFU_APP_ID", type = "plain_text", text = cloudflare_calls_sfu_app.online.uid },
    { name = "SFU_APP_SECRET", type = "secret_text", text = cloudflare_calls_sfu_app.online.secret },
  ]
}

# Serves https://<name>.<account subdomain>.workers.dev.
resource "cloudflare_workers_script_subdomain" "online" {
  account_id       = var.cloudflare_account_id
  script_name      = cloudflare_workers_script.online.script_name
  enabled          = true
  previews_enabled = false
}

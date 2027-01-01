variable "cloudflare_account_id" {
  type        = string
  description = "Cloudflare account ID (dashboard → Workers & Pages, right sidebar)."
}

variable "name" {
  type        = string
  default     = "bad2027-online"
  description = "Name of the Worker and the SFU app."
  validation {
    condition     = startswith(var.name, "bad2027")
    error_message = "The name must start with bad2027, so nothing else in the account is touched."
  }
}

variable "origins" {
  type        = list(string)
  default     = ["https://bad2027.vercel.app", "https://bad2027-*.vercel.app", "http://localhost:5188", "http://127.0.0.1:5188"]
  description = "Pages that may use the rooms. A * stands for part of a host name, as in previews."
}

variable "rooms_open" {
  type        = number
  default     = 30
  description = "Rooms that may be open at once, over all visitors."
}

variable "rooms_per_day" {
  type        = number
  default     = 150
  description = "Rooms that may be made in a day (UTC)."
}

variable "room_minutes" {
  type        = number
  default     = 90
  description = "Minutes until a room closes. It closes earlier when nobody uses it."
}

variable "matches_base" {
  type        = number
  default     = 0
  description = "Matches played before the server counted. The total on the start menu begins here."
  validation {
    condition     = var.matches_base >= 0 && floor(var.matches_base) == var.matches_base
    error_message = "A number of matches is whole and not negative."
  }
}

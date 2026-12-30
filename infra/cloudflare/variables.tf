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

variable "rooms_open" {
  type        = number
  default     = 6
  description = "Rooms that may be open at once, over all visitors."
}

variable "rooms_per_day" {
  type        = number
  default     = 15
  description = "Rooms that may be made in a day (UTC). A full room sends about 6,000 WebSocket messages; the free plan allows 100,000 Durable Object requests a day."
}

variable "room_minutes" {
  type        = number
  default     = 15
  description = "Minutes until a room closes."
}

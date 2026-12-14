## Table `customers`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `uuid` | Primary |
| `name` | `text` |  |
| `email` | `text` |  |

## Table `courses`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `uuid` | Primary |
| `type` | `course_type` |  |
| `title` | `text` |  |
| `duration_minutes` | `int8` |  |

## Table `slots`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `uuid` | Primary |
| `course_id` | `uuid` | Foreign key → `courses.id` |
| `starts_at` | `timestamptz` |  |
| `capacity` | `int8` |  |
| `status` | `slot_status` |  |

## Table `bookings`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `uuid` | Primary |
| `slot_id` | `uuid` | Foreign key → `slots.id` |
| `customer_id` | `uuid` | Nullable, Foreign key → `customers.id` |
| `source` | `booking_source` |  |
| `partner_booking_id` | `text` |  Nullable Unique |
| `seats` | `int8` |  |
| `status` | `booking_status` |  |
| `created_at` | `timestamptz` |  |

## Table `partner_sessions`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `id` | `uuid` | Primary |
| `slot_id` | `uuid` | Foreign key → `slots.id` |
| `partner` | `text` |  |
| `session_id` | `text` |  |
| `external_ref` | `text` |  |
| `last_pushed_capacity` | `int8` |  Nullable |
| `last_synced_at` | `timestamptz` |  Nullable |

Unique together:
- `partner` + `session_id`
- `partner` + `slot_id`

## Table `webhook_events`

### Columns

| Name | Type | Constraints |
|------|------|-------------|
| `event_id` | `text` | Primary |
| `type` | `text` |  |
| `received_at` | `timestamptz` |  |
| `processed_at` | `timestamptz` |  Nullable |

## Custom Types / Enums

### `course_type`

`pottery` | `cooking` | `scrapbooking`

### `slot_status`

`open` | `cancelled`

### `booking_status`

`confirmed` | `cancelled` | `overbooked`

### `booking_source`

`daisy` | `artisia`



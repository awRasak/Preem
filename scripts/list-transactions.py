import json, urllib.request, os

def load_env():
    env = {}
    for line in open(".env.local"):
        line = line.strip()
        if "=" in line and not line.startswith("#"):
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"')
    return env
env = load_env()
URL = env["NEXT_PUBLIC_SUPABASE_URL"]
KEY = env["SUPABASE_SERVICE_ROLE_KEY"]

def fetch(table, select, order=None):
    url = f"{URL}/rest/v1/{table}?select={select}"
    if order:
        url += f"&order={order}"
    req = urllib.request.Request(url, headers={"apikey": KEY, "Authorization": f"Bearer {KEY}"})
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())

def fmt_dt(s):
    return (s or "")[:19]

# Purchases
print("=" * 100)
print("PURCHASES (drop unlocks) — 23 rows")
print("=" * 100)
rows = fetch("purchases", "id,drop_id,track_id,fan_name,fan_email,amount_kobo,gateway,status,paystack_ref,created_at,purchased_at", "created_at.desc")
for r in rows:
    amt = (r.get("amount_kobo") or 0)/100
    print(f'{fmt_dt(r.get("created_at"))} | {r.get("status")} | {amt:,.2f} | {r.get("gateway")} | {r.get("fan_name")} | {r.get("fan_email")} | ref={r.get("paystack_ref")}')
print(f"TOTAL purchases: {len(rows)} | sum={sum((r.get('amount_kobo') or 0) for r in rows)/100:,.2f}")

# Show tickets
print()
print("=" * 100)
print("SHOW TICKETS")
print("=" * 100)
rows = fetch("show_tickets", "id,show_id,fan_name,fan_email,amount_kobo,gateway,status,paystack_ref,created_at,purchased_at", "created_at.desc")
for r in rows:
    amt = (r.get("amount_kobo") or 0)/100
    print(f'{fmt_dt(r.get("created_at"))} | {r.get("status")} | {amt:,.2f} | {r.get("gateway")} | {r.get("fan_name")} | {r.get("fan_email")} | ref={r.get("paystack_ref")}')
print(f"TOTAL tickets: {len(rows)} | sum={sum((r.get('amount_kobo') or 0) for r in rows)/100:,.2f}")

# Gifts
print()
print("=" * 100)
print("GIFTS (tips)")
print("=" * 100)
rows = fetch("gifts", "id,artist_id,fan_name,fan_email,amount_kobo,gateway,status,paystack_ref,created_at,paid_at", "created_at.desc")
for r in rows:
    amt = (r.get("amount_kobo") or 0)/100
    print(f'{fmt_dt(r.get("created_at"))} | {r.get("status")} | {amt:,.2f} | {r.get("gateway")} | {r.get("fan_name")} | {r.get("fan_email")} | ref={r.get("paystack_ref")}')
print(f"TOTAL gifts: {len(rows)} | sum={sum((r.get('amount_kobo') or 0) for r in rows)/100:,.2f}")

# Merch
print()
print("=" * 100)
print("MERCH ORDERS")
print("=" * 100)
rows = fetch("merch_orders", "id,item_id,fan_name,fan_email,quantity,amount_kobo,gateway,status,paystack_ref,created_at,purchased_at", "created_at.desc")
for r in rows:
    amt = (r.get("amount_kobo") or 0)/100
    print(f'{fmt_dt(r.get("created_at"))} | {r.get("status")} | {amt:,.2f} | qty={r.get("quantity")} | {r.get("gateway")} | {r.get("fan_name")} | {r.get("fan_email")} | ref={r.get("paystack_ref")}')
print(f"TOTAL merch: {len(rows)} | sum={sum((r.get('amount_kobo') or 0) for r in rows)/100:,.2f}")

# Distribution unlocks
print()
print("=" * 100)
print("DISTRIBUTION UNLOCKS (artist-paid)")
print("=" * 100)
rows = fetch("distribution_unlocks", "drop_id,reference,amount_kobo,status,created_at", "created_at.desc")
for r in rows:
    amt = (r.get("amount_kobo") or 0)/100
    print(f'{fmt_dt(r.get("created_at"))} | {r.get("status")} | {amt:,.2f} | ref={r.get("reference")}')
print(f"TOTAL unlocks: {len(rows)} | sum={sum((r.get('amount_kobo') or 0) for r in rows)/100:,.2f}")

# Royalty earnings
print()
print("=" * 100)
print("ROYALTY EARNINGS")
print("=" * 100)
rows = fetch("royalty_earnings", "job_id,period,track_id,artist_id,source_gross_pence,amount_kobo,paid_out,paid_at,created_at", "created_at.desc")
for r in rows:
    amt = (r.get("amount_kobo") or 0)/100
    print(f'{fmt_dt(r.get("created_at"))} | period={r.get("period")} | {amt:,.2f} | paid_out={r.get("paid_out")} | artist={r.get("artist_id")}')
print(f"TOTAL royalty earnings: {len(rows)} | sum={sum((r.get('amount_kobo') or 0) for r in rows)/100:,.2f}")

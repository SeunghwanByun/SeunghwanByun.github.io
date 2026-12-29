"""Fetch detailed GA4 stats and encrypt them into admin/stats.enc.json."""
import datetime
import json
import os
import pathlib
import zoneinfo

from google.analytics.data_v1beta import BetaAnalyticsDataClient
from google.analytics.data_v1beta.types import DateRange, Dimension, Metric, RunReportRequest
from google.oauth2 import service_account

import vault

KST = zoneinfo.ZoneInfo("Asia/Seoul")
TARGET = pathlib.Path(__file__).resolve().parent.parent / "admin" / "stats.enc.json"
OWN_HOST = "seunghwanbyun.github.io"
PERIODS = (7, 28, 90)
TOP = 30


def report(client, property_id, days, dimensions, metrics):
    response = client.run_report(RunReportRequest(
        property=f"properties/{property_id}",
        date_ranges=[DateRange(start_date=f"{days - 1}daysAgo", end_date="today")],
        dimensions=[Dimension(name=name) for name in dimensions],
        metrics=[Metric(name=name) for name in metrics],
    ))
    return [
        [value.value for value in row.dimension_values] + [int(value.value) for value in row.metric_values]
        for row in response.rows
    ]


def top(rows, column):
    return sorted(rows, key=lambda row: row[column], reverse=True)[:TOP]


def daily(rows, today):
    found = {row[0]: row[1:] for row in rows}
    days = [today - datetime.timedelta(days=offset) for offset in reversed(range(max(PERIODS)))]
    return [[day.isoformat(), *found.get(day.strftime("%Y%m%d"), [0, 0, 0])] for day in days]


def collect(client, property_id, today):
    get = lambda *args: report(client, property_id, *args)
    periods = {}
    for days in PERIODS:
        totals = get(days, [], ["activeUsers", "sessions", "screenPageViews"])
        referrers = get(days, ["pageReferrer"], ["screenPageViews"])
        periods[str(days)] = {
            "totals": totals[0] if totals else [0, 0, 0],
            "sources": top(get(days, ["sessionSource", "sessionMedium"], ["sessions"]), 2),
            "referrers": top([row for row in referrers if row[0] and OWN_HOST not in row[0].lower()], 1),
            "landings": top(get(days, ["landingPage", "sessionSource"], ["sessions"]), 2),
            "pages": top(get(days, ["pagePath"], ["screenPageViews"]), 1),
            "countries": top(get(days, ["country"], ["activeUsers"]), 1),
            "devices": top(get(days, ["deviceCategory"], ["activeUsers"]), 1),
        }
    rows = get(max(PERIODS), ["date"], ["activeUsers", "sessions", "screenPageViews"])
    return {"daily": daily(rows, today), "periods": periods}


def main():
    password = os.environ.get("ADMIN_PASSWORD")
    if not password:
        print("ADMIN_PASSWORD secret is not set; skipping admin stats.")
        return
    vault.check_password(password)

    credentials = service_account.Credentials.from_service_account_info(
        json.loads(os.environ["GA4_SERVICE_ACCOUNT_KEY"]),
        scopes=["https://www.googleapis.com/auth/analytics.readonly"],
    )
    client = BetaAnalyticsDataClient(credentials=credentials)
    now = datetime.datetime.now(tz=KST)
    stats = collect(client, os.environ["GA4_PROPERTY_ID"], now.date())

    # Encryption output always differs, so skip unchanged data to avoid empty commits.
    if TARGET.exists():
        try:
            old = vault.decrypt_file(TARGET, "stats", password)
            old.pop("changedAt", None)
            if old == stats:
                print("Admin stats unchanged.")
                return
        except vault.WrongPassword:
            print("Password changed; re-encrypting.")
    vault.encrypt_file(TARGET, "stats", {**stats, "changedAt": now.isoformat(timespec="minutes")}, password)


if __name__ == "__main__":
    main()

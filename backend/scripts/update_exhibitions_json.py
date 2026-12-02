import argparse
import asyncio
import json
from pathlib import Path
import sys

BASE_DIR = Path(__file__).resolve().parents[1]
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from museum_scraper import (
    EVENT_JSON_PATH,
    backfill_exhibition_gallery,
    refresh_exhibition_events,
)


async def main():
    parser = argparse.ArgumentParser(description="Update or backfill exhibitions JSON")
    parser.add_argument(
        "--backfill-gallery",
        action="store_true",
        help="Backfill exhibit gallery photos for existing JSON entries missing gallery",
    )
    parser.add_argument(
        "--active-since",
        default="",
        help="Only backfill permanent or exhibitions ending on/after YYYY-MM-DD",
    )
    parser.add_argument("--concurrency", type=int, default=12)
    args = parser.parse_args()

    if args.backfill_gallery:
        result = await backfill_exhibition_gallery(
            only_active_since=args.active_since,
            concurrency=args.concurrency,
        )
    else:
        result = await refresh_exhibition_events(force=True)

    if EVENT_JSON_PATH.exists():
        payload = json.loads(EVENT_JSON_PATH.read_text(encoding="utf-8"))
        print(f"updated events: {len(payload)}")
        print(f"target: {EVENT_JSON_PATH}")
    else:
        print("event json not generated")
    print(result)


if __name__ == "__main__":
    asyncio.run(main())

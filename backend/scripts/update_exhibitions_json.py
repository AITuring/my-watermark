import asyncio
import json
from pathlib import Path
import sys

BASE_DIR = Path(__file__).resolve().parents[1]
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from museum_scraper import EVENT_JSON_PATH, refresh_exhibition_events


async def main():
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

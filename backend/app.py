import asyncio
from dataclasses import asdict
import os
from typing import Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
import uvicorn

from museum_scraper import (
    EVENT_JSON_PATH,
    LEGACY_EVENT_JSON_PATH,
    MUSEUM_NAMES,
    get_exhibition_overview,
    list_exhibition_events,
    proxy_image,
    refresh_exhibition_events,
    search_all_chinese_museums,
)

app = FastAPI()

# 配置 CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health_check():
    return {"status": "ok", "message": "服务正常运行"}


# ─── Museum API Endpoints ────────────────────────────────

event_refresh_task: Optional[asyncio.Task] = None
EVENT_REFRESH_INTERVAL_SECONDS = int(os.getenv("MUSEUM_EVENT_REFRESH_SECONDS", "86400"))


async def _event_refresh_loop():
    while True:
        try:
            await refresh_exhibition_events(force=True)
        except Exception as exc:
            print(f"展览数据刷新失败: {exc}")
        await asyncio.sleep(EVENT_REFRESH_INTERVAL_SECONDS)


@app.on_event("startup")
async def startup_event_refresh():
    global event_refresh_task
    try:
        await refresh_exhibition_events(force=True)
    except Exception as exc:
        print(f"启动时刷新展览数据失败: {exc}")
    event_refresh_task = asyncio.create_task(_event_refresh_loop())


@app.on_event("shutdown")
async def shutdown_event_refresh():
    global event_refresh_task
    if event_refresh_task and not event_refresh_task.done():
        event_refresh_task.cancel()
        try:
            await event_refresh_task
        except asyncio.CancelledError:
            pass
    event_refresh_task = None


@app.get("/api/museum/search")
async def museum_search(
    keyword: str = Query(..., min_length=1, description="搜索关键词"),
    museums: Optional[str] = Query(None, description="博物馆ID列表，逗号分隔"),
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=50),
):
    """搜索中国各大博物馆藏品"""
    museum_ids = museums.split(",") if museums else None
    results = await search_all_chinese_museums(keyword, museum_ids, page, size)

    response = {}
    for mid, sr in results.items():
        response[mid] = {
            "museum_id": sr.museum_id,
            "museum_name": sr.museum_name,
            "total": sr.total,
            "page": sr.page,
            "page_size": sr.page_size,
            "error": sr.error,
            "items": [asdict(item) for item in sr.items],
        }
    return response


@app.get("/api/museum/list")
async def museum_list():
    """获取支持的博物馆列表"""
    return {
        mid: {
            "id": mid,
            "name": name,
        }
        for mid, name in MUSEUM_NAMES.items()
    }


@app.get("/api/museum/image-proxy")
async def museum_image_proxy(
    url: str = Query(..., description="图片 URL"),
):
    """代理获取博物馆图片（绕过 CORS 限制）"""
    result = await proxy_image(url)
    if result is None:
        raise HTTPException(status_code=404, detail="图片获取失败或地址不允许代理")

    data, content_type = result
    return Response(
        content=data,
        media_type=content_type,
        headers={
            "Cache-Control": "public, max-age=86400",
            "Access-Control-Allow-Origin": "*",
            "X-Content-Type-Options": "nosniff",
        },
    )


@app.get("/api/museum/events")
async def museum_events(
    city: str = Query("", description="城市过滤"),
    start_date: str = Query("", description="开始日期 YYYY-MM-DD"),
    end_date: str = Query("", description="结束日期 YYYY-MM-DD"),
    keyword: str = Query("", description="关键词"),
    order: str = Query("", description="排序类型（all/latest/hot/ending/upcoming/ended）"),
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=2000),
):
    return await list_exhibition_events(
        city=city,
        start_date=start_date,
        end_date=end_date,
        keyword=keyword,
        order=order,
        page=page,
        size=size,
    )


@app.post("/api/museum/events/refresh")
async def museum_events_refresh():
    return await refresh_exhibition_events(force=True)


@app.get("/api/museum/events/overview")
async def museum_events_overview(
    city: str = Query("", description="城市过滤"),
    start_date: str = Query("", description="开始日期 YYYY-MM-DD"),
    end_date: str = Query("", description="结束日期 YYYY-MM-DD"),
    keyword: str = Query("", description="关键词"),
    event_limit: int = Query(800, ge=1, le=5000, description="返回事件数量上限"),
):
    return await get_exhibition_overview(
        city=city,
        start_date=start_date,
        end_date=end_date,
        keyword=keyword,
        event_limit=event_limit,
    )


@app.get("/api/museum/events/raw")
async def museum_events_raw():
    target = EVENT_JSON_PATH if EVENT_JSON_PATH.exists() else LEGACY_EVENT_JSON_PATH
    if not target.exists():
        return {"items": [], "total": 0, "message": "数据文件不存在，请先触发刷新"}
    return Response(
        content=target.read_text(encoding="utf-8"),
        media_type="application/json",
        headers={"Cache-Control": "no-cache"},
    )


if __name__ == "__main__":
    print("启动博物馆后端服务...")
    print("服务地址: http://0.0.0.0:8000")
    print("API文档: http://0.0.0.0:8000/docs")
    print("健康检查: http://0.0.0.0:8000/health")
    uvicorn.run(app, host="0.0.0.0", port=8000)

"""
博物馆藏品数据采集模块
从各大博物馆官网获取藏品数据，支持故宫博物院、中国国家博物馆等
"""

import httpx
from bs4 import BeautifulSoup
import json
import re
import time
import hashlib
import asyncio
import ipaddress
import os
import socket
from pathlib import Path
from datetime import datetime, date
from typing import List, Dict, Optional, Any
from dataclasses import dataclass, asdict, field
from urllib.parse import quote, urljoin, urlparse

COMMON_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    "Accept-Encoding": "gzip, deflate, br",
}

# ─── Data Types ─────────────────────────────────────────


@dataclass
class ArtifactResult:
    id: str
    title: str
    dynasty: str = ""
    category: str = ""
    museum: str = ""
    museum_id: str = ""
    image_url: str = ""
    thumbnail_url: str = ""
    detail_url: str = ""
    description: str = ""
    material: str = ""
    dimensions: str = ""
    artist: str = ""
    source_url: str = ""


@dataclass
class SearchResult:
    items: List[ArtifactResult] = field(default_factory=list)
    total: int = 0
    page: int = 1
    page_size: int = 20
    museum_id: str = ""
    museum_name: str = ""
    error: str = ""


# ─── Cache ──────────────────────────────────────────────

_cache: Dict[str, tuple] = {}
CACHE_TTL = 600  # 10 minutes


def _get_cache(key: str) -> Optional[Any]:
    if key in _cache:
        data, ts = _cache[key]
        if time.time() - ts < CACHE_TTL:
            return data
        del _cache[key]
    return None


def _set_cache(key: str, data: Any):
    _cache[key] = (data, time.time())
    if len(_cache) > 500:
        oldest_key = min(_cache, key=lambda k: _cache[k][1])
        del _cache[oldest_key]


# ─── 故宫博物院 (Palace Museum) ─────────────────────────

PALACE_MUSEUM_ID = "palace"
PALACE_MUSEUM_NAME = "故宫博物院"


async def search_palace_museum(
    keyword: str, page: int = 1, size: int = 20
) -> SearchResult:
    """
    搜索故宫博物院数字文物库 (digicol.dpm.org.cn)
    故宫数字文物库提供了丰富的藏品数据，包括书画、陶瓷、青铜器等
    """
    cache_key = f"palace:{keyword}:{page}:{size}"
    cached = _get_cache(cache_key)
    if cached:
        return cached

    result = SearchResult(
        museum_id=PALACE_MUSEUM_ID,
        museum_name=PALACE_MUSEUM_NAME,
        page=page,
        page_size=size,
    )

    try:
        async with httpx.AsyncClient(
            timeout=15.0, follow_redirects=True, verify=False
        ) as client:
            # 故宫数字文物库搜索 API
            headers = {
                **COMMON_HEADERS,
                "Referer": "https://digicol.dpm.org.cn/",
                "Origin": "https://digicol.dpm.org.cn",
            }

            # 尝试故宫数字文物库搜索接口
            search_url = "https://digicol.dpm.org.cn/cultural/search"
            try:
                resp = await client.post(
                    search_url,
                    json={
                        "keyword": keyword,
                        "pageNo": page,
                        "pageSize": size,
                    },
                    headers={**headers, "Content-Type": "application/json"},
                )
                if resp.status_code == 200:
                    data = resp.json()
                    if isinstance(data, dict):
                        items_data = data.get("data", data.get("result", data.get("list", [])))
                        if isinstance(items_data, dict):
                            items_data = items_data.get("list", items_data.get("records", []))
                        total = data.get("total", data.get("count", 0))
                        if isinstance(items_data, list) and len(items_data) > 0:
                            result.total = total or len(items_data)
                            for item in items_data:
                                artifact = _parse_palace_item(item)
                                if artifact:
                                    result.items.append(artifact)
                            if result.items:
                                _set_cache(cache_key, result)
                                return result
            except Exception:
                pass

            # 备选：通过搜索页面获取数据
            try:
                search_page_url = f"https://digicol.dpm.org.cn/search?keyword={quote(keyword)}&page={page}"
                resp = await client.get(search_page_url, headers=headers)
                if resp.status_code == 200:
                    items = _parse_palace_html(resp.text, keyword)
                    if items:
                        result.items = items[: size]
                        result.total = len(items)
                        _set_cache(cache_key, result)
                        return result
            except Exception:
                pass

            # 备选：通过藏品分类列表获取
            try:
                list_url = "https://digicol.dpm.org.cn/cultural/list"
                resp = await client.post(
                    list_url,
                    json={"keyword": keyword, "pageNo": page, "pageSize": size},
                    headers={**headers, "Content-Type": "application/json"},
                )
                if resp.status_code == 200:
                    data = resp.json()
                    items_data = _extract_list_data(data)
                    if items_data:
                        result.total = len(items_data)
                        for item in items_data[:size]:
                            artifact = _parse_palace_item(item)
                            if artifact:
                                result.items.append(artifact)
                        if result.items:
                            _set_cache(cache_key, result)
                            return result
            except Exception:
                pass

    except Exception as e:
        result.error = f"连接故宫博物院失败: {str(e)}"

    if not result.items and not result.error:
        result.error = "故宫博物院数字文物库暂无搜索结果或接口不可用"
    return result


def _parse_palace_item(item: dict) -> Optional[ArtifactResult]:
    """解析故宫藏品数据"""
    try:
        title = item.get("name", item.get("title", item.get("culturalName", "")))
        if not title:
            return None

        item_id = str(item.get("id", item.get("culturalId", hashlib.md5(title.encode()).hexdigest()[:12])))
        image = item.get("image", item.get("imageUrl", item.get("pic", item.get("coverImg", ""))))
        if image and not image.startswith("http"):
            image = f"https://digicol.dpm.org.cn{image}"

        return ArtifactResult(
            id=f"palace-{item_id}",
            title=title,
            dynasty=item.get("dynasty", item.get("era", item.get("age", ""))),
            category=item.get("type", item.get("category", item.get("culturalType", ""))),
            museum=PALACE_MUSEUM_NAME,
            museum_id=PALACE_MUSEUM_ID,
            image_url=image,
            thumbnail_url=image,
            detail_url=item.get("detailUrl", f"https://digicol.dpm.org.cn/cultural/detail/{item_id}"),
            description=item.get("description", item.get("desc", item.get("remark", ""))),
            material=item.get("material", item.get("texture", "")),
            dimensions=item.get("size", item.get("dimensions", "")),
        )
    except Exception:
        return None


def _parse_palace_html(html: str, keyword: str) -> List[ArtifactResult]:
    """解析故宫搜索页面 HTML"""
    items = []
    try:
        soup = BeautifulSoup(html, "html.parser")
        cards = soup.select(".search-item, .cultural-item, .result-item, .card-item, [class*=item], [class*=card]")
        for card in cards[:30]:
            title_el = card.select_one("h3, h4, .title, .name, [class*=title], [class*=name]")
            img_el = card.select_one("img")
            link_el = card.select_one("a[href]")

            title = title_el.get_text(strip=True) if title_el else ""
            if not title or keyword.lower() not in title.lower():
                continue

            image = ""
            if img_el:
                image = img_el.get("src", img_el.get("data-src", ""))
                if image and not image.startswith("http"):
                    image = urljoin("https://digicol.dpm.org.cn", image)

            detail_url = ""
            if link_el:
                href = link_el.get("href", "")
                if href:
                    detail_url = urljoin("https://digicol.dpm.org.cn", href)

            dynasty_el = card.select_one(".dynasty, .era, .age, [class*=dynasty], [class*=era]")
            dynasty = dynasty_el.get_text(strip=True) if dynasty_el else ""

            items.append(ArtifactResult(
                id=f"palace-{hashlib.md5(title.encode()).hexdigest()[:12]}",
                title=title,
                dynasty=dynasty,
                museum=PALACE_MUSEUM_NAME,
                museum_id=PALACE_MUSEUM_ID,
                image_url=image,
                thumbnail_url=image,
                detail_url=detail_url,
            ))
    except Exception:
        pass
    return items


def _extract_list_data(data: Any) -> Optional[list]:
    """从嵌套的 JSON 响应中提取列表数据"""
    if isinstance(data, list):
        return data
    if isinstance(data, dict):
        for key in ["data", "result", "list", "records", "items", "content"]:
            val = data.get(key)
            if isinstance(val, list) and len(val) > 0:
                return val
            if isinstance(val, dict):
                inner = _extract_list_data(val)
                if inner:
                    return inner
    return None


# ─── 中国国家博物馆 (National Museum of China) ──────────

NATIONAL_MUSEUM_ID = "national"
NATIONAL_MUSEUM_NAME = "中国国家博物馆"


async def search_national_museum(
    keyword: str, page: int = 1, size: int = 20
) -> SearchResult:
    """
    搜索中国国家博物馆 (www.chnmuseum.cn)
    """
    cache_key = f"national:{keyword}:{page}:{size}"
    cached = _get_cache(cache_key)
    if cached:
        return cached

    result = SearchResult(
        museum_id=NATIONAL_MUSEUM_ID,
        museum_name=NATIONAL_MUSEUM_NAME,
        page=page,
        page_size=size,
    )

    try:
        async with httpx.AsyncClient(
            timeout=15.0, follow_redirects=True, verify=False
        ) as client:
            headers = {
                **COMMON_HEADERS,
                "Referer": "https://www.chnmuseum.cn/",
            }

            # 尝试搜索接口
            try:
                search_url = f"https://www.chnmuseum.cn/zp/searchlist.shtml?keywords={quote(keyword)}"
                resp = await client.get(search_url, headers=headers)
                if resp.status_code == 200:
                    items = _parse_chnmuseum_html(resp.text, "https://www.chnmuseum.cn")
                    if items:
                        result.items = items[(page - 1) * size: page * size]
                        result.total = len(items)
                        _set_cache(cache_key, result)
                        return result
            except Exception:
                pass

            # 备选：藏品列表页面
            try:
                list_url = f"https://www.chnmuseum.cn/zp/zpml/index_{page}.shtml"
                resp = await client.get(list_url, headers=headers)
                if resp.status_code == 200:
                    items = _parse_chnmuseum_html(resp.text, "https://www.chnmuseum.cn")
                    filtered = [i for i in items if keyword.lower() in i.title.lower()] if keyword else items
                    if filtered:
                        result.items = filtered[:size]
                        result.total = len(filtered)
                        _set_cache(cache_key, result)
                        return result
            except Exception:
                pass

            # 备选：直接搜索
            try:
                search_url = f"https://www.chnmuseum.cn/search/?kw={quote(keyword)}"
                resp = await client.get(search_url, headers=headers)
                if resp.status_code == 200:
                    items = _parse_chnmuseum_html(resp.text, "https://www.chnmuseum.cn")
                    if items:
                        result.items = items[:size]
                        result.total = len(items)
                        _set_cache(cache_key, result)
                        return result
            except Exception:
                pass

    except Exception as e:
        result.error = f"连接中国国家博物馆失败: {str(e)}"

    if not result.items and not result.error:
        result.error = "中国国家博物馆暂无搜索结果或接口不可用"
    return result


def _parse_chnmuseum_html(html: str, base_url: str) -> List[ArtifactResult]:
    """解析国博页面"""
    items = []
    try:
        soup = BeautifulSoup(html, "html.parser")
        cards = soup.select(
            ".list-item, .zp-item, .collection-item, .search-result-item, "
            "[class*=collection], [class*=item], li.item, .pic-list li"
        )
        for card in cards[:40]:
            title_el = card.select_one("h3, h4, .title, .name, p.tit, [class*=title], [class*=name], a")
            img_el = card.select_one("img")
            link_el = card.select_one("a[href]")

            title = title_el.get_text(strip=True) if title_el else ""
            if not title or len(title) < 2:
                continue

            image = ""
            if img_el:
                image = img_el.get("src", img_el.get("data-src", img_el.get("data-original", "")))
                if image and not image.startswith("http"):
                    image = urljoin(base_url, image)

            detail_url = ""
            if link_el:
                href = link_el.get("href", "")
                if href and href != "#":
                    detail_url = urljoin(base_url, href)

            desc_el = card.select_one(".desc, .info, .summary, p:not(.tit)")
            desc = desc_el.get_text(strip=True) if desc_el else ""

            items.append(ArtifactResult(
                id=f"national-{hashlib.md5(title.encode()).hexdigest()[:12]}",
                title=title,
                museum=NATIONAL_MUSEUM_NAME,
                museum_id=NATIONAL_MUSEUM_ID,
                image_url=image,
                thumbnail_url=image,
                detail_url=detail_url,
                description=desc,
            ))
    except Exception:
        pass
    return items


# ─── 上海博物馆 (Shanghai Museum) ───────────────────────

SHANGHAI_MUSEUM_ID = "shanghai"
SHANGHAI_MUSEUM_NAME = "上海博物馆"


async def search_shanghai_museum(
    keyword: str, page: int = 1, size: int = 20
) -> SearchResult:
    """搜索上海博物馆 (www.shanghaimuseum.net)"""
    cache_key = f"shanghai:{keyword}:{page}:{size}"
    cached = _get_cache(cache_key)
    if cached:
        return cached

    result = SearchResult(
        museum_id=SHANGHAI_MUSEUM_ID,
        museum_name=SHANGHAI_MUSEUM_NAME,
        page=page,
        page_size=size,
    )

    try:
        async with httpx.AsyncClient(
            timeout=15.0, follow_redirects=True, verify=False
        ) as client:
            headers = {
                **COMMON_HEADERS,
                "Referer": "https://www.shanghaimuseum.net/",
            }

            # 上海博物馆搜索
            try:
                search_url = f"https://www.shanghaimuseum.net/mu/search/list?keyword={quote(keyword)}&pageNum={page}&pageSize={size}"
                resp = await client.get(search_url, headers=headers)
                if resp.status_code == 200:
                    try:
                        data = resp.json()
                        items_data = _extract_list_data(data)
                        if items_data:
                            result.total = data.get("total", len(items_data))
                            for item in items_data:
                                artifact = _parse_generic_museum_item(
                                    item, SHANGHAI_MUSEUM_NAME, SHANGHAI_MUSEUM_ID,
                                    "https://www.shanghaimuseum.net"
                                )
                                if artifact:
                                    result.items.append(artifact)
                    except Exception:
                        items = _parse_generic_html(
                            resp.text, "https://www.shanghaimuseum.net",
                            SHANGHAI_MUSEUM_NAME, SHANGHAI_MUSEUM_ID
                        )
                        result.items = items[:size]
                        result.total = len(items)
            except Exception:
                pass

            # 备选：藏品页面
            if not result.items:
                try:
                    collection_url = f"https://www.shanghaimuseum.net/mu/frontend/pg/collection/list?keyword={quote(keyword)}&pageNum={page}&pageSize={size}"
                    resp = await client.get(collection_url, headers=headers)
                    if resp.status_code == 200:
                        data = resp.json()
                        items_data = _extract_list_data(data)
                        if items_data:
                            result.total = len(items_data)
                            for item in items_data:
                                artifact = _parse_generic_museum_item(
                                    item, SHANGHAI_MUSEUM_NAME, SHANGHAI_MUSEUM_ID,
                                    "https://www.shanghaimuseum.net"
                                )
                                if artifact:
                                    result.items.append(artifact)
                except Exception:
                    pass

    except Exception as e:
        result.error = f"连接上海博物馆失败: {str(e)}"

    if not result.items and not result.error:
        result.error = "上海博物馆暂无搜索结果或接口不可用"
    if result.items:
        _set_cache(cache_key, result)
    return result


# ─── 南京博物院 (Nanjing Museum) ────────────────────────

NANJING_MUSEUM_ID = "nanjing"
NANJING_MUSEUM_NAME = "南京博物院"


async def search_nanjing_museum(
    keyword: str, page: int = 1, size: int = 20
) -> SearchResult:
    """搜索南京博物院"""
    cache_key = f"nanjing:{keyword}:{page}:{size}"
    cached = _get_cache(cache_key)
    if cached:
        return cached

    result = SearchResult(
        museum_id=NANJING_MUSEUM_ID,
        museum_name=NANJING_MUSEUM_NAME,
        page=page,
        page_size=size,
    )

    try:
        async with httpx.AsyncClient(
            timeout=15.0, follow_redirects=True, verify=False
        ) as client:
            headers = {**COMMON_HEADERS, "Referer": "https://www.njmuseum.com/"}

            try:
                search_url = f"https://www.njmuseum.com/zh/collectionSearch?keyword={quote(keyword)}"
                resp = await client.get(search_url, headers=headers)
                if resp.status_code == 200:
                    items = _parse_generic_html(
                        resp.text, "https://www.njmuseum.com",
                        NANJING_MUSEUM_NAME, NANJING_MUSEUM_ID
                    )
                    if items:
                        result.items = items[:size]
                        result.total = len(items)
            except Exception:
                pass
    except Exception as e:
        result.error = f"连接南京博物院失败: {str(e)}"

    if not result.items and not result.error:
        result.error = "南京博物院暂无搜索结果或接口不可用"
    if result.items:
        _set_cache(cache_key, result)
    return result


# ─── 河南博物院 (Henan Museum) ──────────────────────────

HENAN_MUSEUM_ID = "henan"
HENAN_MUSEUM_NAME = "河南博物院"


async def search_henan_museum(
    keyword: str, page: int = 1, size: int = 20
) -> SearchResult:
    """搜索河南博物院"""
    cache_key = f"henan:{keyword}:{page}:{size}"
    cached = _get_cache(cache_key)
    if cached:
        return cached

    result = SearchResult(
        museum_id=HENAN_MUSEUM_ID,
        museum_name=HENAN_MUSEUM_NAME,
        page=page,
        page_size=size,
    )

    try:
        async with httpx.AsyncClient(
            timeout=15.0, follow_redirects=True, verify=False
        ) as client:
            headers = {**COMMON_HEADERS, "Referer": "https://www.hnmuseum.com/"}

            try:
                search_url = f"https://www.hnmuseum.com/collection/search?keyword={quote(keyword)}"
                resp = await client.get(search_url, headers=headers)
                if resp.status_code == 200:
                    items = _parse_generic_html(
                        resp.text, "https://www.hnmuseum.com",
                        HENAN_MUSEUM_NAME, HENAN_MUSEUM_ID
                    )
                    if items:
                        result.items = items[:size]
                        result.total = len(items)
            except Exception:
                pass
    except Exception as e:
        result.error = f"连接河南博物院失败: {str(e)}"

    if not result.items and not result.error:
        result.error = "河南博物院暂无搜索结果或接口不可用"
    if result.items:
        _set_cache(cache_key, result)
    return result


# ─── 陕西历史博物馆 (Shaanxi History Museum) ────────────

SHAANXI_MUSEUM_ID = "shaanxi"
SHAANXI_MUSEUM_NAME = "陕西历史博物馆"


async def search_shaanxi_museum(
    keyword: str, page: int = 1, size: int = 20
) -> SearchResult:
    """搜索陕西历史博物馆"""
    cache_key = f"shaanxi:{keyword}:{page}:{size}"
    cached = _get_cache(cache_key)
    if cached:
        return cached

    result = SearchResult(
        museum_id=SHAANXI_MUSEUM_ID,
        museum_name=SHAANXI_MUSEUM_NAME,
        page=page,
        page_size=size,
    )

    try:
        async with httpx.AsyncClient(
            timeout=15.0, follow_redirects=True, verify=False
        ) as client:
            headers = {**COMMON_HEADERS, "Referer": "https://www.sxhm.com/"}

            try:
                search_url = f"https://www.sxhm.com/collection/search?keyword={quote(keyword)}"
                resp = await client.get(search_url, headers=headers)
                if resp.status_code == 200:
                    items = _parse_generic_html(
                        resp.text, "https://www.sxhm.com",
                        SHAANXI_MUSEUM_NAME, SHAANXI_MUSEUM_ID
                    )
                    if items:
                        result.items = items[:size]
                        result.total = len(items)
            except Exception:
                pass
    except Exception as e:
        result.error = f"连接陕西历史博物馆失败: {str(e)}"

    if not result.items and not result.error:
        result.error = "陕西历史博物馆暂无搜索结果或接口不可用"
    if result.items:
        _set_cache(cache_key, result)
    return result


# ─── 湖南博物院 (Hunan Museum) ──────────────────────────

HUNAN_MUSEUM_ID = "hunan"
HUNAN_MUSEUM_NAME = "湖南博物院"


async def search_hunan_museum(
    keyword: str, page: int = 1, size: int = 20
) -> SearchResult:
    """搜索湖南博物院"""
    cache_key = f"hunan:{keyword}:{page}:{size}"
    cached = _get_cache(cache_key)
    if cached:
        return cached

    result = SearchResult(
        museum_id=HUNAN_MUSEUM_ID,
        museum_name=HUNAN_MUSEUM_NAME,
        page=page,
        page_size=size,
    )

    try:
        async with httpx.AsyncClient(
            timeout=15.0, follow_redirects=True, verify=False
        ) as client:
            headers = {**COMMON_HEADERS, "Referer": "https://www.hnmuseum.com/"}

            try:
                resp = await client.get(
                    f"https://www.hnmuseum.com/zh/collections?keyword={quote(keyword)}",
                    headers=headers,
                )
                if resp.status_code == 200:
                    items = _parse_generic_html(
                        resp.text, "https://www.hnmuseum.com",
                        HUNAN_MUSEUM_NAME, HUNAN_MUSEUM_ID
                    )
                    if items:
                        result.items = items[:size]
                        result.total = len(items)
            except Exception:
                pass
    except Exception as e:
        result.error = f"连接湖南博物院失败: {str(e)}"

    if not result.items and not result.error:
        result.error = "湖南博物院暂无搜索结果或接口不可用"
    if result.items:
        _set_cache(cache_key, result)
    return result


# ─── 台北故宫博物院 (National Palace Museum) ────────────

TAIPEI_MUSEUM_ID = "taipei"
TAIPEI_MUSEUM_NAME = "台北故宫博物院"


async def search_taipei_museum(
    keyword: str, page: int = 1, size: int = 20
) -> SearchResult:
    """
    搜索台北故宫博物院 Open Data
    台北故宫提供开放数据 API: https://data.npm.gov.tw/
    """
    cache_key = f"taipei:{keyword}:{page}:{size}"
    cached = _get_cache(cache_key)
    if cached:
        return cached

    result = SearchResult(
        museum_id=TAIPEI_MUSEUM_ID,
        museum_name=TAIPEI_MUSEUM_NAME,
        page=page,
        page_size=size,
    )

    try:
        async with httpx.AsyncClient(
            timeout=15.0, follow_redirects=True, verify=False
        ) as client:
            headers = {**COMMON_HEADERS, "Referer": "https://www.npm.gov.tw/"}

            # 台北故宫开放数据 API
            try:
                api_url = (
                    f"https://data.npm.gov.tw/opendata/api/v1/search"
                    f"?keyword={quote(keyword)}&offset={(page-1)*size}&limit={size}"
                )
                resp = await client.get(api_url, headers=headers)
                if resp.status_code == 200:
                    data = resp.json()
                    items_data = _extract_list_data(data)
                    if items_data:
                        result.total = data.get("total", len(items_data))
                        for item in items_data:
                            artifact = _parse_taipei_item(item)
                            if artifact:
                                result.items.append(artifact)
                        if result.items:
                            _set_cache(cache_key, result)
                            return result
            except Exception:
                pass

            # 备选：搜索页面
            try:
                search_url = f"https://www.npm.gov.tw/Article.aspx?sNo=04010001&search={quote(keyword)}"
                resp = await client.get(search_url, headers=headers)
                if resp.status_code == 200:
                    items = _parse_generic_html(
                        resp.text, "https://www.npm.gov.tw",
                        TAIPEI_MUSEUM_NAME, TAIPEI_MUSEUM_ID
                    )
                    if items:
                        result.items = items[:size]
                        result.total = len(items)
            except Exception:
                pass

    except Exception as e:
        result.error = f"连接台北故宫博物院失败: {str(e)}"

    if not result.items and not result.error:
        result.error = "台北故宫博物院暂无搜索结果或接口不可用"
    if result.items:
        _set_cache(cache_key, result)
    return result


def _parse_taipei_item(item: dict) -> Optional[ArtifactResult]:
    """解析台北故宫开放数据"""
    try:
        title = item.get("title", item.get("name", ""))
        if not title:
            return None

        item_id = str(item.get("id", hashlib.md5(title.encode()).hexdigest()[:12]))
        image = item.get("imageUrl", item.get("image", item.get("coverImage", "")))

        return ArtifactResult(
            id=f"taipei-{item_id}",
            title=title,
            dynasty=item.get("dynasty", item.get("era", "")),
            category=item.get("type", item.get("category", "")),
            museum=TAIPEI_MUSEUM_NAME,
            museum_id=TAIPEI_MUSEUM_ID,
            image_url=image,
            thumbnail_url=image,
            detail_url=item.get("url", item.get("detailUrl", "")),
            description=item.get("description", item.get("desc", "")),
            material=item.get("material", ""),
            dimensions=item.get("size", item.get("dimensions", "")),
            artist=item.get("author", item.get("artist", "")),
        )
    except Exception:
        return None


# ─── Generic Parsers ────────────────────────────────────


def _parse_generic_museum_item(
    item: dict, museum_name: str, museum_id: str, base_url: str
) -> Optional[ArtifactResult]:
    """通用博物馆 JSON 项目解析"""
    try:
        name_keys = ["name", "title", "culturalName", "collectionName", "relicName", "artName"]
        title = ""
        for k in name_keys:
            title = item.get(k, "")
            if title:
                break
        if not title:
            return None

        item_id = str(item.get("id", hashlib.md5(title.encode()).hexdigest()[:12]))

        image_keys = ["image", "imageUrl", "pic", "coverImg", "img", "thumbnail", "photo"]
        image = ""
        for k in image_keys:
            image = item.get(k, "")
            if image:
                break
        if image and not image.startswith("http"):
            image = urljoin(base_url, image)

        dynasty_keys = ["dynasty", "era", "age", "period", "年代"]
        dynasty = ""
        for k in dynasty_keys:
            dynasty = item.get(k, "")
            if dynasty:
                break

        return ArtifactResult(
            id=f"{museum_id}-{item_id}",
            title=title,
            dynasty=dynasty,
            category=item.get("type", item.get("category", item.get("classification", ""))),
            museum=museum_name,
            museum_id=museum_id,
            image_url=image,
            thumbnail_url=image,
            detail_url=item.get("detailUrl", item.get("url", "")),
            description=item.get("description", item.get("desc", item.get("remark", ""))),
            material=item.get("material", item.get("texture", item.get("质地", ""))),
            dimensions=item.get("size", item.get("dimensions", item.get("尺寸", ""))),
            artist=item.get("author", item.get("artist", "")),
        )
    except Exception:
        return None


def _parse_generic_html(
    html: str, base_url: str, museum_name: str, museum_id: str
) -> List[ArtifactResult]:
    """通用 HTML 解析 — 适用于大多数博物馆网站结构"""
    items = []
    try:
        soup = BeautifulSoup(html, "html.parser")

        selectors = [
            ".collection-item", ".search-item", ".result-item",
            ".list-item", ".card-item", ".art-item",
            "[class*=collection] li", "[class*=list] li",
            ".pic-list li", ".grid-item", "article",
        ]

        cards = []
        for sel in selectors:
            cards = soup.select(sel)
            if len(cards) >= 2:
                break

        if not cards:
            cards = soup.select("li, .item, .card")

        seen_titles = set()
        for card in cards[:40]:
            title_el = card.select_one(
                "h2, h3, h4, .title, .name, .tit, "
                "[class*=title], [class*=name]"
            )
            if not title_el:
                link_with_text = card.select_one("a")
                if link_with_text and link_with_text.get_text(strip=True):
                    title_el = link_with_text

            title = title_el.get_text(strip=True) if title_el else ""
            if not title or len(title) < 2 or title in seen_titles:
                continue
            seen_titles.add(title)

            img_el = card.select_one("img")
            image = ""
            if img_el:
                image = (
                    img_el.get("src", "")
                    or img_el.get("data-src", "")
                    or img_el.get("data-original", "")
                    or img_el.get("data-lazy", "")
                )
                if image and not image.startswith("http"):
                    image = urljoin(base_url, image)

            link_el = card.select_one("a[href]")
            detail_url = ""
            if link_el:
                href = link_el.get("href", "")
                if href and href != "#" and href != "javascript:;":
                    detail_url = urljoin(base_url, href)

            dynasty = ""
            for cls in ["dynasty", "era", "age", "date", "period"]:
                dyn_el = card.select_one(f".{cls}, [class*={cls}]")
                if dyn_el:
                    dynasty = dyn_el.get_text(strip=True)
                    break

            desc_el = card.select_one(".desc, .info, .summary, .intro, p")
            desc = ""
            if desc_el and desc_el != title_el:
                desc = desc_el.get_text(strip=True)

            items.append(ArtifactResult(
                id=f"{museum_id}-{hashlib.md5(title.encode()).hexdigest()[:12]}",
                title=title,
                dynasty=dynasty,
                museum=museum_name,
                museum_id=museum_id,
                image_url=image,
                thumbnail_url=image,
                detail_url=detail_url,
                description=desc,
            ))
    except Exception:
        pass
    return items


# ─── Unified Search ─────────────────────────────────────

MUSEUM_SEARCHERS = {
    PALACE_MUSEUM_ID: search_palace_museum,
    NATIONAL_MUSEUM_ID: search_national_museum,
    SHANGHAI_MUSEUM_ID: search_shanghai_museum,
    NANJING_MUSEUM_ID: search_nanjing_museum,
    HENAN_MUSEUM_ID: search_henan_museum,
    SHAANXI_MUSEUM_ID: search_shaanxi_museum,
    HUNAN_MUSEUM_ID: search_hunan_museum,
    TAIPEI_MUSEUM_ID: search_taipei_museum,
}

MUSEUM_NAMES = {
    PALACE_MUSEUM_ID: PALACE_MUSEUM_NAME,
    NATIONAL_MUSEUM_ID: NATIONAL_MUSEUM_NAME,
    SHANGHAI_MUSEUM_ID: SHANGHAI_MUSEUM_NAME,
    NANJING_MUSEUM_ID: NANJING_MUSEUM_NAME,
    HENAN_MUSEUM_ID: HENAN_MUSEUM_NAME,
    SHAANXI_MUSEUM_ID: SHAANXI_MUSEUM_NAME,
    HUNAN_MUSEUM_ID: HUNAN_MUSEUM_NAME,
    TAIPEI_MUSEUM_ID: TAIPEI_MUSEUM_NAME,
}


async def search_all_chinese_museums(
    keyword: str,
    museum_ids: Optional[List[str]] = None,
    page: int = 1,
    size: int = 20,
) -> Dict[str, SearchResult]:
    """并发搜索多个博物馆"""
    if museum_ids is None:
        museum_ids = list(MUSEUM_SEARCHERS.keys())

    tasks = {}
    for mid in museum_ids:
        if mid in MUSEUM_SEARCHERS:
            tasks[mid] = MUSEUM_SEARCHERS[mid](keyword, page, size)

    results = {}
    settled = await asyncio.gather(*tasks.values(), return_exceptions=True)

    for mid, res in zip(tasks.keys(), settled):
        if isinstance(res, Exception):
            results[mid] = SearchResult(
                museum_id=mid,
                museum_name=MUSEUM_NAMES.get(mid, mid),
                error=f"搜索失败: {str(res)}",
            )
        else:
            results[mid] = res

    return results


# ─── Image Proxy ────────────────────────────────────────


ALLOWED_PROXY_IMAGE_TYPES = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "image/avif",
}
MAX_PROXY_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_PROXY_CACHE_BYTES = 2 * 1024 * 1024   # 2 MB per cached entry
MAX_PROXY_REDIRECTS = 3


def _is_public_ip(raw_ip: str) -> bool:
    try:
        addr = ipaddress.ip_address(raw_ip)
    except ValueError:
        return False
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
        addr = addr.ipv4_mapped
    return (
        addr.is_global
        and not addr.is_private
        and not addr.is_loopback
        and not addr.is_link_local
        and not addr.is_multicast
        and not addr.is_reserved
        and not addr.is_unspecified
    )


async def _is_safe_proxy_url(url: str) -> bool:
    try:
        parsed = urlparse(url)
    except ValueError:
        return False

    if parsed.scheme not in ("http", "https"):
        return False
    if not parsed.hostname or parsed.username or parsed.password:
        return False
    if parsed.port not in (None, 80, 443):
        return False

    hostname = parsed.hostname.lower().rstrip(".")
    if hostname in ("localhost",) or hostname.endswith((".local", ".internal", ".localhost")):
        return False

    # Reject literal non-public IP addresses before DNS lookup.
    try:
        ipaddress.ip_address(hostname)
        return _is_public_ip(hostname)
    except ValueError:
        pass

    try:
        port = parsed.port or (443 if parsed.scheme == "https" else 80)
        loop = asyncio.get_running_loop()
        infos = await loop.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
    except OSError:
        return False

    if not infos:
        return False
    return all(_is_public_ip(info[4][0]) for info in infos)


async def proxy_image(url: str) -> Optional[tuple[bytes, str]]:
    """代理获取博物馆图片（解决 CORS 问题，含 SSRF 防护与体积限制）"""
    if not url or not await _is_safe_proxy_url(url):
        return None

    cache_key = f"img:{hashlib.md5(url.encode()).hexdigest()}"
    cached = _get_cache(cache_key)
    if cached:
        return cached

    verify_tls = os.getenv("MUSEUM_IMAGE_PROXY_INSECURE_TLS", "").lower() not in ("1", "true", "yes")
    current_url = url

    try:
        async with httpx.AsyncClient(
            timeout=20.0, follow_redirects=False, verify=verify_tls
        ) as client:
            for _ in range(MAX_PROXY_REDIRECTS + 1):
                parsed = urlparse(current_url)
                headers = {
                    **COMMON_HEADERS,
                    "Referer": f"{parsed.scheme}://{parsed.netloc}/",
                    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                }
                async with client.stream("GET", current_url, headers=headers) as resp:
                    if resp.status_code in (301, 302, 303, 307, 308):
                        location = resp.headers.get("location")
                        if not location:
                            return None
                        next_url = urljoin(current_url, location)
                        if not await _is_safe_proxy_url(next_url):
                            return None
                        current_url = next_url
                        continue

                    if resp.status_code != 200:
                        return None

                    raw_content_type = resp.headers.get("content-type", "").split(";", 1)[0].strip().lower()
                    if raw_content_type == "image/jpg":
                        raw_content_type = "image/jpeg"
                    if raw_content_type not in ALLOWED_PROXY_IMAGE_TYPES:
                        return None

                    declared_len = resp.headers.get("content-length")
                    if declared_len and declared_len.isdigit() and int(declared_len) > MAX_PROXY_IMAGE_BYTES:
                        return None

                    chunks = bytearray()
                    async for chunk in resp.aiter_bytes():
                        chunks.extend(chunk)
                        if len(chunks) > MAX_PROXY_IMAGE_BYTES:
                            return None

                    result = (bytes(chunks), raw_content_type)
                    if len(chunks) <= MAX_PROXY_CACHE_BYTES:
                        _set_cache(cache_key, result)
                    return result
    except Exception:
        pass

    return None


@dataclass
class ExhibitionEvent:
    id: str
    title: str
    museum: str
    city: str
    start_date: str
    end_date: str
    highlights: List[str] = field(default_factory=list)
    address: str = ""
    hall: str = ""
    fee: str = ""
    open_hours: str = ""
    city_slug: str = ""
    cover_url: str = ""
    poster_url: str = ""
    gallery: List[Dict[str, str]] = field(default_factory=list)
    rating_stars: float = 0.0
    likes_count: int = 0
    source: str = ""
    source_url: str = ""
    updated_at: str = ""
    raw_excerpt: str = ""


def _today_iso() -> str:
    return datetime.now().strftime("%Y-%m-%d")


def _parse_iso_date(value: str) -> Optional[date]:
    if not value:
        return None
    normalized = value.strip()
    for fmt in ("%Y-%m-%d", "%Y/%m/%d", "%Y.%m.%d"):
        try:
            return datetime.strptime(normalized, fmt).date()
        except Exception:
            continue
    return None


def _normalize_date_text(value: str) -> Optional[str]:
    if not value:
        return None
    text = value.strip()
    direct = _parse_iso_date(text)
    if direct:
        return direct.strftime("%Y-%m-%d")

    text = text.replace("年", "-").replace("月", "-").replace("日", "")
    text = re.sub(r"[./]", "-", text)
    text = re.sub(r"\s+", "", text)
    text = re.sub(r"-{2,}", "-", text).strip("-")

    direct = _parse_iso_date(text)
    if direct:
        return direct.strftime("%Y-%m-%d")

    md = re.search(r"(?P<m>\d{1,2})-(?P<d>\d{1,2})", text)
    if md:
        current_year = datetime.now().year
        candidate = f"{current_year}-{int(md.group('m')):02d}-{int(md.group('d')):02d}"
        dt = _parse_iso_date(candidate)
        if dt:
            return dt.strftime("%Y-%m-%d")

    return None


def _extract_date_range_from_text(text: str) -> tuple[Optional[str], Optional[str]]:
    if not text:
        return None, None
    compact = text.replace("至", "-").replace("—", "-").replace("~", "-")
    date_candidates = re.findall(r"\d{4}[./-]\d{1,2}[./-]\d{1,2}|\d{1,2}月\d{1,2}日", compact)
    normalized = [_normalize_date_text(item) for item in date_candidates]
    normalized = [item for item in normalized if item]
    if len(normalized) >= 2:
        return normalized[0], normalized[1]
    if len(normalized) == 1:
        return normalized[0], normalized[0]
    return None, None


def _to_highlights(value: Any) -> List[str]:
    if value is None:
        return []
    if isinstance(value, list):
        raw_items = [str(item).strip() for item in value if str(item).strip()]
    elif isinstance(value, str):
        parts = re.split(r"(?:[；;。！？\n]+|(?<!\d)\.(?!\d)\s+)", value)
        raw_items = [p.strip() for p in parts if p.strip()]
    else:
        return []
    return _clean_highlights(raw_items)[:6]


_COPYRIGHT_TAIL_RE = re.compile(
    r"(?:展览现场\s*)?©\s*iDaily\s*Media.*$|版权所有[，,、\s]*未经授权禁止使用.*$",
    re.IGNORECASE,
)
_CJK_INNER_SPACE_RE = re.compile(
    r"(?<=[\u4e00-\u9fa5，。、；：！？（）「」《》【】])\s+(?=[\u4e00-\u9fa5，。、；：！？（）「」《》【】])"
)


def _clean_cjk_spacing(text: str) -> str:
    cleaned = re.sub(r"\s+", " ", (text or "")).strip()
    return _CJK_INNER_SPACE_RE.sub("", cleaned)


def _clean_highlights(items: List[str]) -> List[str]:
    cleaned: List[str] = []
    for item in items:
        text = _COPYRIGHT_TAIL_RE.sub("", str(item or "")).strip()
        text = _clean_cjk_spacing(text).strip(" 。；;·")
        if not text:
            continue
        if "idaily media" in text.lower() or "未经授权禁止使用" in text:
            continue
        if text in {"展览现场", "部分展品", "展品欣赏"}:
            continue
        cleaned.append(text)
    return cleaned


CITY_SLUG_INFO: Dict[str, tuple[str, str, bool]] = {
    # Domestic single-city (slug -> (canonical_city, region, allow_prefecture_subcity))
    "beijing": ("北京", "domestic", False),
    "shanghai": ("上海", "domestic", False),
    "guangzhou": ("广州", "domestic", False),
    "shenzhen": ("深圳", "domestic", False),
    "hangzhou": ("杭州", "domestic", False),
    "suzhou": ("苏州", "domestic", False),
    "nanjing": ("南京", "domestic", False),
    "ningbo": ("宁波", "domestic", False),
    "chengdu": ("成都", "domestic", False),
    "chongqing": ("重庆", "domestic", False),
    "xian": ("西安", "domestic", False),
    "wuhan": ("武汉", "domestic", False),
    "changsha": ("长沙", "domestic", False),
    "hefei": ("合肥", "domestic", False),
    "tianjin": ("天津", "domestic", False),
    "taiyuan": ("太原", "domestic", False),
    "shenyang": ("沈阳", "domestic", False),
    "changchun": ("长春", "domestic", False),
    "kunming": ("昆明", "domestic", False),
    "xiamen": ("厦门", "domestic", False),
    "qingdao": ("青岛", "domestic", False),
    "dalian": ("大连", "domestic", False),
    "harbin": ("哈尔滨", "domestic", False),
    "fuzhou": ("福州", "domestic", False),
    "wuxi": ("无锡", "domestic", False),
    "hongkong": ("香港", "domestic", False),
    "macao": ("澳门", "domestic", False),
    "taipei": ("台北", "domestic", False),
    # Domestic multi-city / provincial hubs
    "zhengzhou": ("郑州", "domestic", True),
    "jinan": ("济南", "domestic", True),
    "gansu": ("兰州", "domestic", True),
    "guangxi": ("南宁", "domestic", True),
    "hebei": ("石家庄", "domestic", True),
    "jiangxi": ("南昌", "domestic", True),
    "heilongjiang": ("哈尔滨", "domestic", True),
    # Overseas cities
    "tokyo": ("东京", "overseas", False),
    "osaka": ("大阪", "overseas", False),
    "kyoto-nara": ("京都·奈良", "overseas", False),
    "nagoya": ("名古屋", "overseas", False),
    "singapore": ("新加坡", "overseas", False),
    "paris": ("巴黎", "overseas", False),
    "london": ("伦敦", "overseas", False),
    "berlin": ("柏林", "overseas", False),
    "zurich": ("苏黎世", "overseas", False),
    "geneva": ("日内瓦", "overseas", False),
    "newyork": ("纽约", "overseas", False),
    "washington": ("华盛顿", "overseas", False),
    "vancouver": ("温哥华", "overseas", False),
    "sydney": ("悉尼", "overseas", False),
    "seoul": ("首尔", "overseas", False),
    "rome": ("罗马", "overseas", False),
    "milan": ("米兰", "overseas", False),
    "florence": ("佛罗伦萨", "overseas", False),
    "madrid": ("马德里", "overseas", False),
    "barcelona": ("巴塞罗那", "overseas", False),
    "amsterdam": ("阿姆斯特丹", "overseas", False),
    "vienna": ("维也纳", "overseas", False),
    "melbourne": ("墨尔本", "overseas", False),
    "losangeles": ("洛杉矶", "overseas", False),
    "sanfrancisco": ("旧金山", "overseas", False),
    "boston": ("波士顿", "overseas", False),
    "chicago": ("芝加哥", "overseas", False),
    "toronto": ("多伦多", "overseas", False),
}

_PROVINCE_PREFIX_RE = re.compile(
    r"^(?:黑龙江|内蒙古|宁夏回族|新疆维吾尔|广西壮族|西藏|[\u4e00-\u9fa5]{2,3})(?:省|自治区)?"
)
_KNOWN_SUBCITIES = (
    "郑州", "洛阳", "安阳", "开封", "南阳", "商丘", "新乡", "许昌",
    "济南", "青岛", "烟台", "威海", "淄博", "曲阜", "济宁", "潍坊", "临沂",
    "兰州", "敦煌", "酒泉", "嘉峪关", "天水", "武威", "张掖",
    "南宁", "桂林", "柳州", "玉林", "北海", "梧州",
    "石家庄", "保定", "唐山", "邯郸", "定州", "秦皇岛", "承德", "沧州", "邢台", "张家口",
    "南昌", "景德镇", "赣州", "吉安", "井冈山", "瑞金", "九江", "上饶", "抚州",
    "哈尔滨", "大庆", "齐齐哈尔", "牡丹江", "佳木斯",
)
_MUSEUM_STATUS_PREFIX_RE = re.compile(
    r"^(?:(?:已结束|未开始|进行中|即将结束|闭馆中|暂停开放|暂闭|展讯)\s*[|｜·\-:：]?\s*)+"
)
_MUSEUM_PAREN_HALL_RE = re.compile(
    r"[（(]([^（）()]{1,36})[）)]\s*$"
)
_HALL_INDICATOR_RE = re.compile(
    r"(?:展厅|展区|展室|临展|特展|陈列室|大宴会厅|宴会厅|北广场|南广场|广场|负一层|地下|一层|二层|三层|四层|五层|\d+层|\d+楼|B\d|F\d|\dF|厅$|楼$|层$)"
)
_MUSEUM_TRAILING_HALL_RE = re.compile(
    r"^(.*?[）)])\s*([一二三四五六七八九十\dA-Za-z]+(?:层|楼|号)?(?:临展|特展|主题)?展厅.*)$"
)
_PERMANENT_TEXT_RE = re.compile(
    r"常设展|常设陈列|长期陈列|长期展出|永久展|-\s*待定|至\s*待定"
)


def _clean_museum_and_hall(museum: str, hall: str = "") -> tuple[str, str]:
    clean_museum = _MUSEUM_STATUS_PREFIX_RE.sub("", (museum or "").strip()).strip()
    clean_hall = _clean_cjk_spacing(hall or "")

    trailing_match = _MUSEUM_TRAILING_HALL_RE.match(clean_museum)
    if trailing_match:
        clean_museum = trailing_match.group(1).strip()
        extracted = trailing_match.group(2).strip()
        if not clean_hall:
            clean_hall = extracted

    paren_match = _MUSEUM_PAREN_HALL_RE.search(clean_museum)
    if paren_match:
        inner = paren_match.group(1).strip()
        # Only move floor/gallery annotations to hall; keep branch/foreign names on museum
        if _HALL_INDICATOR_RE.search(inner) and not re.search(r"(?:东馆|西馆|北馆|南馆|本部|分馆|淮海路馆|主馆)$", inner):
            base = clean_museum[:paren_match.start()].strip()
            if base:
                clean_museum = base
                if not clean_hall:
                    clean_hall = inner
                elif inner not in clean_hall:
                    clean_hall = f"{inner} · {clean_hall}"

    clean_museum = clean_museum or "未知场馆"
    if clean_hall == clean_museum:
        clean_hall = ""
    elif clean_hall.startswith(clean_museum):
        stripped_hall = clean_hall[len(clean_museum):].strip()
        if stripped_hall.startswith(("（", "(")) and stripped_hall.endswith(("）", ")")):
            stripped_hall = stripped_hall[1:-1].strip()
        clean_hall = stripped_hall
    return clean_museum, clean_hall


def _fix_invalid_iso_date(value: str) -> str:
    text = (value or "").strip()
    if not text:
        return ""
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})$", text)
    if not m:
        return _normalize_date_text(text) or ""
    year = int(m.group(1))
    month = int(m.group(2))
    day = int(m.group(3))
    if year > 2050 and 2900 <= year <= 2999:
        year = 2000 + (year % 100)
    if year < 1990 or year > 2040:
        return ""
    try:
        return date(year, month, day).strftime("%Y-%m-%d")
    except ValueError:
        return ""


def _is_permanent_open_hours(title: str, open_hours: str) -> bool:
    return bool(_PERMANENT_TEXT_RE.search(f"{title or ''} {open_hours or ''}"))


def _normalize_event_dates(
    start_date: str,
    end_date: str,
    title: str = "",
    open_hours: str = "",
) -> tuple[str, str]:
    permanent = _is_permanent_open_hours(title, open_hours)
    oh_start, oh_end = _icity_normalize_date_range(open_hours or "")
    s = _fix_invalid_iso_date(oh_start or start_date)
    e = _fix_invalid_iso_date(oh_end or end_date)

    if permanent:
        anchor = s or e or _fix_invalid_iso_date(start_date) or _fix_invalid_iso_date(end_date)
        return anchor, anchor

    if s and e and e < s:
        # Prefer dates directly parsed from open_hours if available; otherwise swap
        if oh_start and oh_end and oh_end >= oh_start:
            return oh_start, oh_end
        return e, s

    if s and not e:
        return s, s
    if e and not s:
        return e, e
    return s, e


def _extract_number_value(value: Any) -> int:
    if value is None:
        return 0
    if isinstance(value, (int, float)):
        return int(value)
    text = str(value).replace(",", "").replace("，", "").strip()
    if not text:
        return 0
    m = re.search(r"(\d+(?:\.\d+)?)\s*([kKwW万]?)", text)
    if not m:
        return 0
    num = float(m.group(1))
    unit = m.group(2).lower()
    if unit in {"w", "万"}:
        num *= 10000
    if unit == "k":
        num *= 1000
    return int(num)


def _extract_rating_stars(value: Any) -> float:
    if value is None:
        return 0.0
    if isinstance(value, (int, float)):
        v = float(value)
        if v > 5:
            v = v / 2 if v <= 10 else 5.0
        return max(0.0, min(5.0, v))
    text = str(value).strip()
    if not text:
        return 0.0
    m = re.search(r"(\d+(?:\.\d+)?)", text)
    if not m:
        return 0.0
    v = float(m.group(1))
    if v > 5:
        v = v / 2 if v <= 10 else 5.0
    return max(0.0, min(5.0, v))


def _extract_events_from_json(payload: Any, source: str, source_url: str) -> List[ExhibitionEvent]:
    events: List[ExhibitionEvent] = []

    def walk(node: Any):
        if isinstance(node, list):
            for item in node:
                walk(item)
            return

        if isinstance(node, dict):
            title = (
                node.get("title")
                or node.get("name")
                or node.get("event_title")
                or node.get("exhibition_title")
                or node.get("exhibitionName")
                or ""
            )

            start = (
                node.get("start_date")
                or node.get("startDate")
                or node.get("begin_date")
                or node.get("beginDate")
                or node.get("open_date")
                or node.get("openDate")
                or ""
            )
            end = (
                node.get("end_date")
                or node.get("endDate")
                or node.get("close_date")
                or node.get("closeDate")
                or node.get("deadline")
                or ""
            )

            museum = (
                node.get("museum")
                or node.get("venue")
                or node.get("institution")
                or node.get("organizer")
                or ""
            )
            city = node.get("city") or node.get("location") or node.get("city_name") or ""

            if title:
                start_date = _normalize_date_text(str(start)) if start else None
                end_date = _normalize_date_text(str(end)) if end else None

                if not start_date or not end_date:
                    fallback_start, fallback_end = _extract_date_range_from_text(
                        f"{node.get('date', '')} {node.get('date_range', '')} {node.get('period', '')}"
                    )
                    start_date = start_date or fallback_start
                    end_date = end_date or fallback_end

                if start_date and end_date:
                    highlights = _to_highlights(
                        node.get("highlights")
                        or node.get("focus")
                        or node.get("key_points")
                        or node.get("tags")
                        or node.get("keywords")
                        or node.get("description")
                        or node.get("summary")
                    )
                    detail_url = (
                        node.get("url")
                        or node.get("link")
                        or node.get("detail_url")
                        or source_url
                    )
                    raw_excerpt = str(node.get("description") or node.get("summary") or "")[:240]
                    cover_url = (
                        node.get("cover")
                        or node.get("cover_url")
                        or node.get("coverUrl")
                        or node.get("image")
                        or node.get("image_url")
                        or node.get("imageUrl")
                        or ""
                    )
                    poster_url = (
                        node.get("poster")
                        or node.get("poster_url")
                        or node.get("posterUrl")
                        or node.get("banner")
                        or node.get("banner_url")
                        or ""
                    )
                    rating_stars = _extract_rating_stars(
                        node.get("rating")
                        or node.get("score")
                        or node.get("stars")
                        or node.get("rank")
                        or node.get("rating_stars")
                    )
                    likes_count = _extract_number_value(
                        node.get("likes")
                        or node.get("likes_count")
                        or node.get("favs")
                        or node.get("favorites")
                        or node.get("hearts")
                        or node.get("heart_count")
                        or node.get("wants")
                    )
                    event_id = hashlib.md5(
                        f"{title}|{museum}|{city}|{start_date}|{end_date}".encode()
                    ).hexdigest()[:16]
                    events.append(
                        ExhibitionEvent(
                            id=f"evt-{event_id}",
                            title=str(title).strip(),
                            museum=str(museum).strip() or "未知场馆",
                            city=str(city).strip() or "未知城市",
                            start_date=start_date,
                            end_date=end_date,
                            highlights=highlights,
                            cover_url=str(cover_url).strip(),
                            poster_url=str(poster_url).strip(),
                            rating_stars=rating_stars,
                            likes_count=likes_count,
                            source=source,
                            source_url=str(detail_url),
                            updated_at=_today_iso(),
                            raw_excerpt=raw_excerpt,
                        )
                    )

            for value in node.values():
                walk(value)

    walk(payload)
    deduped: Dict[str, ExhibitionEvent] = {}
    for event in events:
        key = f"{event.title}|{event.museum}|{event.start_date}|{event.end_date}"
        deduped[key] = event
    return list(deduped.values())


def _extract_events_from_html(html: str, source: str, source_url: str, museum: str = "", city: str = "") -> List[ExhibitionEvent]:
    soup = BeautifulSoup(html, "html.parser")
    cards = soup.select("article, .event, .exhibition, .card, li, .item")
    events: List[ExhibitionEvent] = []
    seen: set[str] = set()

    for card in cards[:200]:
        title_el = card.select_one("h1, h2, h3, h4, .title, [class*=title], a")
        title = title_el.get_text(strip=True) if title_el else ""
        if len(title) < 3 or title in seen:
            continue

        text = card.get_text(" ", strip=True)
        start_date, end_date = _extract_date_range_from_text(text)
        if not start_date or not end_date:
            continue

        link_el = card.select_one("a[href]")
        link = source_url
        if link_el:
            href = link_el.get("href", "")
            if href:
                link = urljoin(source_url, href)

        local_city = city
        if not local_city:
            city_match = re.search(r"(北京|上海|广州|深圳|南京|杭州|苏州|西安|成都|重庆|武汉|郑州|长沙|天津|青岛|厦门)", text)
            local_city = city_match.group(1) if city_match else "未知城市"

        local_museum = museum
        if not local_museum:
            local_museum = title.split("：")[0] if "：" in title else "未知场馆"

        highlights = _to_highlights(text)
        raw_excerpt = text[:240]
        cover_el = card.select_one("img")
        cover_url = ""
        if cover_el:
            src = cover_el.get("src") or cover_el.get("data-src") or ""
            if src:
                cover_url = urljoin(source_url, src)
        rating_stars = _extract_rating_stars(text)
        likes_count = _extract_number_value(text)
        event_id = hashlib.md5(
            f"{title}|{local_museum}|{local_city}|{start_date}|{end_date}".encode()
        ).hexdigest()[:16]

        event = ExhibitionEvent(
            id=f"evt-{event_id}",
            title=title,
            museum=local_museum,
            city=local_city,
            start_date=start_date,
            end_date=end_date,
            highlights=highlights,
            cover_url=cover_url,
            rating_stars=rating_stars,
            likes_count=likes_count,
            source=source,
            source_url=link,
            updated_at=_today_iso(),
            raw_excerpt=raw_excerpt,
        )
        seen.add(title)
        events.append(event)

    return events


WECHAT_EVENT_SOURCES: List[Dict[str, str]] = json.loads(
    os.getenv("MUSEUM_EVENT_SOURCES_JSON", "[]")
)
ICITY_MAX_PAGES = max(1, int(os.getenv("ICITY_MAX_PAGES", "6")))
ICITY_MAX_DETAILS = max(1, int(os.getenv("ICITY_MAX_DETAILS", "8000")))
ICITY_CITY_LIMIT = max(0, int(os.getenv("ICITY_CITY_LIMIT", "0")))
ICITY_AUTH_COOKIE = os.getenv("ICITY_AUTH_COOKIE", "").strip()
ICITY_AUTHORIZATION = os.getenv("ICITY_AUTHORIZATION", "").strip()
BASE_DIR = Path(__file__).resolve().parent
EVENT_JSON_PATH = Path(
    os.getenv("MUSEUM_EVENT_JSON_PATH", str(BASE_DIR / "data" / "exhibitions_latest.json"))
)

_event_store: List[ExhibitionEvent] = []
_event_last_refresh_ts: float = 0.0
_event_last_error: str = ""
EVENT_CACHE_TTL_SECONDS = 60 * 30
_event_refresh_task: Optional[asyncio.Task] = None
ICITY_ORDER_ALIASES: Dict[str, List[str]] = {
    "all": ["all"],
    "latest": ["latest"],
    "hot": ["popular", "hot"],
    "ending": ["ending", "closing", "ending-soon"],
    "upcoming": ["upcoming", "starting", "opening-soon"],
    "ended": ["ended", "past"],
}


def _icity_headers() -> Dict[str, str]:
    headers = {
        **COMMON_HEADERS,
        "Referer": "https://art.icity.ly/",
        "Origin": "https://art.icity.ly",
    }
    if ICITY_AUTH_COOKIE:
        headers["Cookie"] = ICITY_AUTH_COOKIE
    if ICITY_AUTHORIZATION:
        headers["Authorization"] = ICITY_AUTHORIZATION
    return headers


def _ensure_event_storage():
    EVENT_JSON_PATH.parent.mkdir(parents=True, exist_ok=True)


def _canonical_source_url(url: str) -> str:
    return (url or "").strip().rstrip("/").lower()


def _event_dedupe_key(event: ExhibitionEvent) -> str:
    canonical_url = _canonical_source_url(event.source_url)
    if canonical_url:
        return f"url:{canonical_url}"
    museum_clean, _ = _clean_museum_and_hall(event.museum, event.hall)
    slug = (event.city_slug or "").strip().lower()
    return f"meta:{(event.title or '').strip()}|{museum_clean}|{slug or (event.city or '').strip()}"


def _stable_event_id(source_url: str, fallback_seed: str) -> str:
    seed = _canonical_source_url(source_url) or fallback_seed
    return f"evt-{hashlib.md5(seed.encode('utf-8')).hexdigest()[:16]}"


_GALLERY_HEADING_RE = re.compile(
    r"^(?:部分展品|部分展出作品|精选展品|重点展品|展品欣赏|展品预览|主要展品|展出作品)[：:\s]*$"
)
_GALLERY_SECTION_CAPTION_RE = re.compile(
    r"^(?:展览现场|展览海报|展厅现场|现场实景|部分展览现场)[：:\s]*$"
)


def _clean_gallery(items: Any) -> List[Dict[str, str]]:
    if not isinstance(items, list):
        return []
    cleaned: List[Dict[str, str]] = []
    seen: set[str] = set()
    for item in items:
        if isinstance(item, str):
            url = item.strip()
            caption = ""
        elif isinstance(item, dict):
            url = str(item.get("url", "")).strip()
            caption = _COPYRIGHT_TAIL_RE.sub("", _clean_cjk_spacing(str(item.get("caption", "")))).strip(" ：:。；;")
        else:
            continue
        if not url or not url.startswith(("http://", "https://")):
            continue
        lower = url.lower()
        if any(skip in lower for skip in ("imsm-top", "download", "favicon", "qrcode", "logo")):
            continue
        if url in seen:
            continue
        seen.add(url)
        cleaned.append({"url": url, "caption": caption[:140]})
        if len(cleaned) >= 12:
            break
    return cleaned


def _extract_icity_content_and_gallery(
    soup: BeautifulSoup,
    base_url: str,
) -> tuple[List[str], str, List[Dict[str, str]]]:
    content = soup.select_one("div.content")
    if not content:
        return [], "", []

    tokens: List[tuple[str, str]] = []
    text_buf: List[str] = []

    def flush_text():
        if not text_buf:
            return
        joined = _COPYRIGHT_TAIL_RE.sub("", _clean_cjk_spacing("".join(text_buf))).strip()
        text_buf.clear()
        if joined and "idaily media" not in joined.lower() and "未经授权禁止使用" not in joined:
            tokens.append(("text", joined))

    def walk(node: Any):
        name = getattr(node, "name", None)
        if name is None:
            text_buf.append(str(node))
            return
        if name in ("script", "style", "link", "noscript"):
            return
        if name == "p" and "grey" in (node.get("class") or []):
            return
        if name == "br":
            flush_text()
            return
        if name == "img":
            flush_text()
            src = (node.get("src") or node.get("data-src") or "").strip()
            if src:
                tokens.append(("img", urljoin(base_url, src)))
            return
        is_block = name in ("p", "div", "figure", "figcaption", "h1", "h2", "h3", "h4", "li")
        if is_block:
            flush_text()
        for child in node.children:
            walk(child)
        if is_block:
            flush_text()

    walk(content)
    flush_text()

    intro_blocks: List[str] = []
    gallery_raw: List[Dict[str, str]] = []
    seen_img = False
    pending_caption = ""
    current_section_label = ""

    for kind, value in tokens:
        if kind == "text":
            cleaned = value.strip(" ：:")
            if not cleaned:
                continue
            if _GALLERY_HEADING_RE.match(cleaned):
                seen_img = True
                pending_caption = ""
                current_section_label = ""
                continue
            if _GALLERY_SECTION_CAPTION_RE.match(cleaned):
                seen_img = True
                current_section_label = cleaned
                pending_caption = cleaned
                continue
            if not seen_img:
                intro_blocks.append(value)
                pending_caption = cleaned
            else:
                pending_caption = cleaned
        elif kind == "img":
            caption = pending_caption or current_section_label
            # If this is the first image and the immediately preceding text was a short exhibit caption
            # (not a full prose paragraph), move it from intro_blocks to caption
            if not seen_img and intro_blocks and caption == intro_blocks[-1].strip(" ：:"):
                looks_like_caption = len(caption) <= 100 and "。" not in caption[:-1]
                if looks_like_caption:
                    intro_blocks.pop()
                else:
                    caption = ""
            seen_img = True
            gallery_raw.append({"url": value, "caption": caption})
            pending_caption = ""

    intro_text = " ".join(intro_blocks).strip()
    if len(intro_blocks) >= 2:
        highlights = _clean_highlights(intro_blocks)[:6]
    elif intro_blocks and len(intro_blocks[0]) <= 240:
        highlights = _clean_highlights(intro_blocks)[:6]
    else:
        highlights = _to_highlights(intro_text)[:6]
    raw_excerpt = _COPYRIGHT_TAIL_RE.sub("", _clean_cjk_spacing(intro_text)).strip()[:240]
    gallery = _clean_gallery(gallery_raw)
    return highlights, raw_excerpt, gallery


async def backfill_exhibition_gallery(
    only_active_since: str = "",
    concurrency: int = 12,
    max_events: int = 0,
) -> Dict[str, Any]:
    """Backfill exhibit gallery photos & clean curatorial paragraphs for existing JSON records."""
    events = _load_events_from_json()
    if not events:
        return {"total": 0, "updated": 0, "failed": 0}

    targets: List[ExhibitionEvent] = []
    for ev in events:
        if ev.gallery:
            continue
        if not ev.source_url or "art.icity.ly/events/" not in ev.source_url:
            continue
        if only_active_since:
            is_perm = _is_permanent_open_hours(ev.title, ev.open_hours) or (ev.start_date == ev.end_date)
            if not is_perm and ev.end_date and ev.end_date < only_active_since:
                continue
        targets.append(ev)

    if max_events > 0:
        targets = targets[:max_events]

    if not targets:
        return {"total": len(events), "targets": 0, "updated": 0, "failed": 0}

    semaphore = asyncio.Semaphore(max(1, concurrency))
    updated = 0
    failed = 0

    async with httpx.AsyncClient(timeout=15.0, follow_redirects=True, verify=False) as client:
        async def fetch_one(ev: ExhibitionEvent):
            nonlocal updated, failed
            async with semaphore:
                try:
                    resp = await client.get(ev.source_url, headers=_icity_headers())
                    if resp.status_code != 200:
                        failed += 1
                        return
                    soup = BeautifulSoup(resp.text, "html.parser")
                    hl, excerpt, gallery = _extract_icity_content_and_gallery(soup, ev.source_url)
                    if gallery:
                        ev.gallery = gallery
                    if hl:
                        ev.highlights = hl
                    if excerpt:
                        ev.raw_excerpt = excerpt
                    updated += 1
                except Exception:
                    failed += 1

        await asyncio.gather(*(fetch_one(ev) for ev in targets))

    merged = merge_exhibition_events(events, [])
    _persist_events(merged)
    return {
        "total": len(merged),
        "targets": len(targets),
        "updated": updated,
        "failed": failed,
        "with_gallery": sum(1 for e in merged if e.gallery),
    }


def normalize_exhibition_event(event: ExhibitionEvent) -> ExhibitionEvent:
    city_slug = (event.city_slug or "").strip().lower()
    address = _clean_cjk_spacing(event.address or "")
    title = _clean_cjk_spacing(event.title or "")
    open_hours = _clean_cjk_spacing(event.open_hours or "")
    fee = _clean_cjk_spacing(event.fee or "")
    museum, hall = _clean_museum_and_hall(event.museum or "", event.hall or "")
    city = _icity_extract_city(address, fallback="", city_slug=city_slug, raw_city=event.city or "")
    start_date, end_date = _normalize_event_dates(
        event.start_date or "",
        event.end_date or "",
        title=title,
        open_hours=open_hours,
    )
    highlights = _clean_highlights(event.highlights or [])[:6]
    gallery = _clean_gallery(event.gallery or [])
    raw_excerpt = _COPYRIGHT_TAIL_RE.sub("", _clean_cjk_spacing(event.raw_excerpt or "")).strip()[:240]
    source_url = (event.source_url or "").strip()
    event_id = event.id or _stable_event_id(source_url, f"{title}|{museum}|{city_slug or city}")
    # iDaily/icity pages do not provide structured ratings/likes; never keep scraped noise
    rating_stars = 0.0 if (event.source or "") == "icity" else event.rating_stars
    likes_count = 0 if (event.source or "") == "icity" else event.likes_count

    return ExhibitionEvent(
        id=event_id,
        title=title,
        museum=museum,
        city=city,
        start_date=start_date,
        end_date=end_date,
        highlights=highlights,
        address=address,
        hall=hall,
        fee=fee,
        open_hours=open_hours,
        city_slug=city_slug,
        cover_url=(event.cover_url or "").strip(),
        poster_url=(event.poster_url or "").strip(),
        gallery=gallery,
        rating_stars=rating_stars,
        likes_count=likes_count,
        source=(event.source or "").strip(),
        source_url=source_url,
        updated_at=(event.updated_at or "").strip(),
        raw_excerpt=raw_excerpt,
    )


def _merge_event_record(existing: ExhibitionEvent, incoming: ExhibitionEvent) -> ExhibitionEvent:
    a = normalize_exhibition_event(existing)
    b = normalize_exhibition_event(incoming)
    # Prefer the fresher updated_at as primary, while filling blanks from the other
    if (a.updated_at or "") > (b.updated_at or ""):
        primary, secondary = a, b
    else:
        primary, secondary = b, a

    merged = ExhibitionEvent(
        id=primary.id or secondary.id,
        title=primary.title or secondary.title,
        museum=primary.museum if primary.museum != "未知场馆" else secondary.museum,
        city=primary.city if primary.city != "未知城市" else secondary.city,
        start_date=primary.start_date or secondary.start_date,
        end_date=primary.end_date or secondary.end_date,
        highlights=primary.highlights if primary.highlights else secondary.highlights,
        address=primary.address or secondary.address,
        hall=primary.hall or secondary.hall,
        fee=primary.fee or secondary.fee,
        open_hours=primary.open_hours or secondary.open_hours,
        city_slug=primary.city_slug or secondary.city_slug,
        cover_url=primary.cover_url or secondary.cover_url,
        poster_url=primary.poster_url or secondary.poster_url,
        gallery=primary.gallery if len(primary.gallery) >= len(secondary.gallery) else secondary.gallery,
        rating_stars=primary.rating_stars or secondary.rating_stars,
        likes_count=primary.likes_count or secondary.likes_count,
        source=primary.source or secondary.source,
        source_url=primary.source_url or secondary.source_url,
        updated_at=max(primary.updated_at or "", secondary.updated_at or ""),
        raw_excerpt=primary.raw_excerpt or secondary.raw_excerpt,
    )
    return normalize_exhibition_event(merged)


def merge_exhibition_events(
    existing: List[ExhibitionEvent],
    incoming: List[ExhibitionEvent],
) -> List[ExhibitionEvent]:
    deduped: Dict[str, ExhibitionEvent] = {}
    for event in existing:
        normalized = normalize_exhibition_event(event)
        key = _event_dedupe_key(normalized)
        deduped[key] = _merge_event_record(deduped[key], normalized) if key in deduped else normalized
    for event in incoming:
        normalized = normalize_exhibition_event(event)
        key = _event_dedupe_key(normalized)
        deduped[key] = _merge_event_record(deduped[key], normalized) if key in deduped else normalized
    return sorted(
        deduped.values(),
        key=lambda item: (item.start_date, item.end_date, item.city, item.museum, item.title, item.id),
    )


def _persist_events(events: List[ExhibitionEvent]):
    _ensure_event_storage()
    payload = [asdict(item) for item in events]
    lines = ["["]
    for idx, item in enumerate(payload):
        suffix = "," if idx < len(payload) - 1 else ""
        lines.append(json.dumps(item, ensure_ascii=False, separators=(",", ":")) + suffix)
    lines.append("]")
    tmp_path = EVENT_JSON_PATH.with_suffix(EVENT_JSON_PATH.suffix + ".tmp")
    tmp_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    os.replace(tmp_path, EVENT_JSON_PATH)


def _load_events_from_json() -> List[ExhibitionEvent]:
    source_path = EVENT_JSON_PATH
    if not source_path.exists():
        return []
    try:
        payload = json.loads(source_path.read_text(encoding="utf-8"))
    except Exception:
        return []
    if not isinstance(payload, list):
        return []
    items: List[ExhibitionEvent] = []
    for row in payload:
        if not isinstance(row, dict):
            continue
        highlights = row.get("highlights", [])
        if not isinstance(highlights, list):
            highlights = []
        items.append(
            ExhibitionEvent(
                id=str(row.get("id", "")),
                title=str(row.get("title", "")),
                museum=str(row.get("museum", "")),
                city=str(row.get("city", "")),
                city_slug=str(row.get("city_slug", "")),
                start_date=str(row.get("start_date", "")),
                end_date=str(row.get("end_date", "")),
                address=str(row.get("address", "")),
                hall=str(row.get("hall", "")),
                fee=str(row.get("fee", "")),
                open_hours=str(row.get("open_hours", "")),
                cover_url=str(row.get("cover_url", "")),
                poster_url=str(row.get("poster_url", "")),
                gallery=_clean_gallery(row.get("gallery", [])),
                rating_stars=_extract_rating_stars(row.get("rating_stars", 0)),
                likes_count=_extract_number_value(row.get("likes_count", 0)),
                highlights=highlights,
                source=str(row.get("source", "")),
                source_url=str(row.get("source_url", "")),
                updated_at=str(row.get("updated_at", "")),
                raw_excerpt=str(row.get("raw_excerpt", "")),
            )
        )
    return items


def _restore_event_store_from_json():
    global _event_store, _event_last_refresh_ts
    if _event_store:
        return
    cached = _load_events_from_json()
    if not cached:
        return
    _event_store = cached
    try:
        _event_last_refresh_ts = EVENT_JSON_PATH.stat().st_mtime
    except Exception:
        _event_last_refresh_ts = time.time()


def _is_refresh_running() -> bool:
    return _event_refresh_task is not None and not _event_refresh_task.done()


def _schedule_background_refresh():
    global _event_refresh_task
    if _is_refresh_running():
        return
    loop = asyncio.get_running_loop()
    _event_refresh_task = loop.create_task(refresh_exhibition_events(force=True))


def _icity_normalize_date_range(text: str) -> tuple[Optional[str], Optional[str]]:
    if not text:
        return None, None
    compact = text.replace("至", "-").replace("—", "-").replace("~", "-")
    m = re.search(
        r"(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日\s*-\s*(?:(\d{4})年\s*)?(\d{1,2})月\s*(\d{1,2})日",
        compact,
    )
    if m:
        start_year = int(m.group(1))
        start_month = int(m.group(2))
        start_day = int(m.group(3))
        end_year = int(m.group(4)) if m.group(4) else start_year
        end_month = int(m.group(5))
        end_day = int(m.group(6))
        if not m.group(4) and end_month < start_month:
            end_year += 1
        start_iso = _normalize_date_text(f"{start_year}-{start_month:02d}-{start_day:02d}")
        end_iso = _normalize_date_text(f"{end_year}-{end_month:02d}-{end_day:02d}")
        return start_iso, end_iso
    return _extract_date_range_from_text(text)


def _extract_known_subcity(address: str, raw_city: str = "") -> str:
    combined = f"{address or ''} {raw_city or ''}"
    for name in _KNOWN_SUBCITIES:
        if name in combined:
            return name
    if address:
        stripped = _PROVINCE_PREFIX_RE.sub("", address.strip())
        m = re.match(r"([\u4e00-\u9fa5]{2,4})市", stripped)
        if m:
            candidate = m.group(1)
            if not re.search(r"(?:路|街|区|县|镇|村|道|巷|广场)$", candidate):
                return candidate
    return ""


def _icity_extract_city(
    address: str,
    fallback: str = "",
    city_slug: str = "",
    raw_city: str = "",
) -> str:
    if fallback:
        return fallback
    slug = (city_slug or "").strip().lower()
    slug_meta = CITY_SLUG_INFO.get(slug)
    if slug_meta:
        canonical_city, region, allow_subcity = slug_meta
        if region == "overseas" or not allow_subcity:
            return canonical_city
        subcity = _extract_known_subcity(address, raw_city)
        return subcity or canonical_city

    subcity = _extract_known_subcity(address, raw_city)
    if subcity:
        return subcity

    if address:
        m = re.search(r"(北京市|上海市|天津市|重庆市|香港|澳门|台北)", address)
        if m:
            city = m.group(1)
            return city[:-1] if city.endswith("市") else city

    cleaned_raw = (raw_city or "").replace("市", "").strip()
    if cleaned_raw and cleaned_raw != "未知城市":
        return cleaned_raw
    return "未知城市"


def _extract_city_links(html: str) -> List[str]:
    soup = BeautifulSoup(html, "html.parser")
    slugs: List[str] = []
    seen: set[str] = set()
    for a in soup.select("a[href]"):
        href = a.get("href", "").strip()
        if not re.match(r"^/[a-z\-]+$", href):
            continue
        slug = href.strip("/")
        if slug in {
            "events",
            "entries",
            "museums",
            "world",
            "hongkong",
            "taiwan",
            "macao",
        }:
            continue
        if slug not in seen:
            seen.add(slug)
            slugs.append(slug)
    return slugs


def _icity_parse_list_page(html: str) -> List[Dict[str, str]]:
    soup = BeautifulSoup(html, "html.parser")
    entries: List[Dict[str, str]] = []
    seen: set[str] = set()

    for item in soup.select("ul.imsm-entries.list > li"):
        link_el = item.select_one("a[href*='/events/']")
        info_el = item.select_one("a.info[href*='/events/']")
        title_el = item.select_one(".title")
        museum_el = item.select_one(".subtitle")
        cover_el = item.select_one("img.cover, img.thumb, img")

        href = ""
        if info_el:
            href = info_el.get("href", "")
        elif link_el:
            href = link_el.get("href", "")
        if not href or "/events/" not in href:
            continue

        slug = href.rstrip("/").split("/")[-1]
        if slug in seen:
            continue
        seen.add(slug)

        title = title_el.get_text(strip=True) if title_el else ""
        museum = museum_el.get_text(" ", strip=True) if museum_el else ""
        museum = museum.replace("展览", "").strip()
        cover_url = ""
        if cover_el:
            src = cover_el.get("src") or cover_el.get("data-src") or ""
            if src:
                cover_url = urljoin("https://art.icity.ly", src)
        entries.append(
            {
                "slug": slug,
                "title": title,
                "museum": museum,
                "url": urljoin("https://art.icity.ly", href),
                "cover_url": cover_url,
            }
        )

    return entries


async def _fetch_icity_event_detail(
    client: httpx.AsyncClient,
    event_meta: Dict[str, str],
    semaphore: asyncio.Semaphore,
) -> Optional[ExhibitionEvent]:
    async with semaphore:
        url = event_meta.get("url", "")
        if not url:
            return None
        try:
            resp = await client.get(url, headers=_icity_headers())
        except Exception:
            return None
        if resp.status_code != 200:
            return None
        html = resp.text
        if "登录" in html and "password" in html and not ICITY_AUTH_COOKIE:
            return None

        soup = BeautifulSoup(html, "html.parser")
        title_el = soup.select_one("h1.nm")
        title = title_el.get_text(strip=True) if title_el else event_meta.get("title", "").strip()
        if not title:
            return None

        info_map: Dict[str, str] = {}
        for row in soup.select("table.info-fields tr"):
            key_el = row.select_one("td.title")
            val_els = row.select("td")
            if not key_el or len(val_els) < 2:
                continue
            key = key_el.get_text(strip=True)
            value = val_els[1].get_text(" ", strip=True)
            info_map[key] = value

        time_text = info_map.get("时间", "").strip()
        is_permanent = _is_permanent_open_hours(title, time_text)
        start_date, end_date = _icity_normalize_date_range(time_text)
        if not is_permanent and (not start_date or not end_date):
            start_date, end_date = _extract_date_range_from_text(soup.get_text(" ", strip=True))
        if is_permanent and not start_date:
            anchor = _today_iso()
            start_date, end_date = anchor, anchor
        start_date, end_date = _normalize_event_dates(
            start_date or "",
            end_date or "",
            title=title,
            open_hours=time_text,
        )
        if not start_date or not end_date:
            return None

        city_slug = event_meta.get("city_slug", "").strip().lower()
        raw_museum = info_map.get("展馆", "").strip() or event_meta.get("museum", "").strip() or "未知场馆"
        address = _clean_cjk_spacing(info_map.get("地址", "").strip())
        city = _icity_extract_city(address, city_slug=city_slug)
        museum, hall = _clean_museum_and_hall(raw_museum, info_map.get("展厅", "").strip())
        fee = _clean_cjk_spacing(info_map.get("费用", "").strip())
        open_hours = _clean_cjk_spacing(time_text)

        highlights, raw_excerpt, gallery = _extract_icity_content_and_gallery(soup, url)
        cover_el = soup.select_one("img.cover")
        poster_el = soup.select_one("img.fit-width")
        cover_url = event_meta.get("cover_url", "").strip()
        poster_url = ""
        if cover_el:
            src = cover_el.get("src") or cover_el.get("data-src") or ""
            if src:
                cover_url = urljoin(url, src)
        if poster_el:
            src = poster_el.get("src") or poster_el.get("data-src") or ""
            if src:
                poster_url = urljoin(url, src)
        rating_stars = _extract_rating_stars(info_map.get("评分")) if info_map.get("评分") else 0.0
        likes_raw = info_map.get("喜欢") or info_map.get("想看")
        likes_count = _extract_number_value(likes_raw) if likes_raw else 0

        event_id = _stable_event_id(url, f"{title}|{museum}|{city_slug or city}")
        return normalize_exhibition_event(
            ExhibitionEvent(
                id=event_id,
                title=title,
                museum=museum,
                city=city,
                start_date=start_date,
                end_date=end_date,
                highlights=highlights,
                address=address,
                hall=hall,
                fee=fee,
                open_hours=open_hours,
                city_slug=city_slug,
                cover_url=cover_url,
                poster_url=poster_url,
                gallery=gallery,
                rating_stars=rating_stars,
                likes_count=likes_count,
                source="icity",
                source_url=url,
                updated_at=_today_iso(),
                raw_excerpt=raw_excerpt,
            )
        )


async def _fetch_icity_events() -> List[ExhibitionEvent]:
    root_url = "https://art.icity.ly/"
    async with httpx.AsyncClient(timeout=15.0, follow_redirects=True, verify=False) as client:
        city_slugs: List[str] = []
        try:
            root = await client.get(root_url, headers=_icity_headers())
            if root.status_code == 200:
                city_slugs = _extract_city_links(root.text)
        except Exception:
            city_slugs = []

        if not city_slugs:
            city_slugs = ["beijing", "shanghai", "guangzhou", "shenzhen", "chengdu", "xian"]
        if ICITY_CITY_LIMIT > 0:
            city_slugs = city_slugs[:ICITY_CITY_LIMIT]

        metas: List[Dict[str, str]] = []
        seen: set[str] = set()
        for city_slug in city_slugs:
            base = f"https://art.icity.ly/{city_slug}?order=all"
            for page in range(1, ICITY_MAX_PAGES + 1):
                join_char = "&" if "?" in base else "?"
                url = f"{base}{join_char}page={page}"
                try:
                    resp = await client.get(url, headers=_icity_headers())
                except Exception:
                    continue
                if resp.status_code != 200:
                    continue
                html = resp.text
                if "页面不存在" in html:
                    continue
                parsed = _icity_parse_list_page(html)
                if not parsed:
                    continue
                new_count = 0
                for item in parsed:
                    if item["slug"] in seen:
                        continue
                    seen.add(item["slug"])
                    item["city_slug"] = city_slug
                    metas.append(item)
                    new_count += 1
                if new_count == 0:
                    break

        if not metas:
            return []

        metas = metas[:ICITY_MAX_DETAILS]
        semaphore = asyncio.Semaphore(8)
        detail_tasks = [
            _fetch_icity_event_detail(client, item, semaphore)
            for item in metas
        ]
        settled = await asyncio.gather(*detail_tasks, return_exceptions=True)
        events: List[ExhibitionEvent] = []
        for result in settled:
            if isinstance(result, ExhibitionEvent):
                events.append(result)
        if events:
            return events

        candidates = [
            "https://art.icity.ly/events",
            "https://art.icity.ly/api/events",
            "https://art.icity.ly/events.json",
        ]
        for url in candidates:
            try:
                resp = await client.get(url, headers=_icity_headers())
            except Exception:
                continue

            if resp.status_code != 200:
                continue

            content_type = resp.headers.get("content-type", "")
            if "json" in content_type:
                try:
                    payload = resp.json()
                    fallback_events = _extract_events_from_json(payload, "icity", url)
                    if fallback_events:
                        return fallback_events
                except Exception:
                    continue
            fallback_events = _extract_events_from_html(resp.text, "icity", url)
            if fallback_events:
                return fallback_events
    return []


def _sort_events_by_order(events: List[ExhibitionEvent], order: str) -> List[ExhibitionEvent]:
    now = datetime.now().date()
    if order == "latest":
        return sorted(
            events,
            key=lambda item: (
                DateTimeSafe.parse_ts(item.updated_at),
                DateTimeSafe.parse_date(item.end_date),
                DateTimeSafe.parse_date(item.start_date),
            ),
            reverse=True,
        )
    if order == "hot":
        return sorted(
            events,
            key=lambda item: (
                item.rating_stars,
                item.likes_count,
                DateTimeSafe.parse_date(item.end_date),
            ),
            reverse=True,
        )
    if order == "ending":
        return sorted(
            [e for e in events if DateTimeSafe.parse_date(e.start_date) != DateTimeSafe.parse_date(e.end_date)],
            key=lambda item: DateTimeSafe.parse_date(item.end_date),
        )
    if order == "upcoming":
        return sorted(
            [e for e in events if DateTimeSafe.parse_date(e.start_date) and DateTimeSafe.parse_date(e.start_date) > now],
            key=lambda item: DateTimeSafe.parse_date(item.start_date),
        )
    if order == "ended":
        return sorted(
            [e for e in events if DateTimeSafe.parse_date(e.end_date) and DateTimeSafe.parse_date(e.end_date) < now],
            key=lambda item: DateTimeSafe.parse_date(item.end_date),
            reverse=True,
        )
    return sorted(events, key=lambda item: (item.start_date, item.end_date, item.city, item.museum))


class DateTimeSafe:
    @staticmethod
    def parse_date(value: str) -> date:
        parsed = _parse_iso_date(value or "")
        return parsed or date.min

    @staticmethod
    def parse_ts(value: str) -> datetime:
        try:
            if value:
                return datetime.fromisoformat(value.replace("Z", "+00:00"))
        except Exception:
            pass
        return datetime.min


async def _fetch_icity_events_by_order(order: str) -> List[ExhibitionEvent]:
    aliases = ICITY_ORDER_ALIASES.get(order, [order] if order else ["all"])
    async with httpx.AsyncClient(timeout=15.0, follow_redirects=True, verify=False) as client:
        for alias in aliases:
            metas: List[Dict[str, str]] = []
            seen: set[str] = set()
            base = f"https://art.icity.ly/?order={alias}"
            for page in range(1, ICITY_MAX_PAGES + 1):
                join_char = "&" if "?" in base else "?"
                url = f"{base}{join_char}page={page}"
                try:
                    resp = await client.get(url, headers=_icity_headers())
                except Exception:
                    continue
                if resp.status_code != 200:
                    continue
                parsed = _icity_parse_list_page(resp.text)
                if not parsed:
                    continue
                new_count = 0
                for item in parsed:
                    if item["slug"] in seen:
                        continue
                    seen.add(item["slug"])
                    metas.append(item)
                    new_count += 1
                if new_count == 0:
                    break
            if not metas:
                continue
            metas = metas[:ICITY_MAX_DETAILS]
            semaphore = asyncio.Semaphore(8)
            detail_tasks = [_fetch_icity_event_detail(client, item, semaphore) for item in metas]
            settled = await asyncio.gather(*detail_tasks, return_exceptions=True)
            events: List[ExhibitionEvent] = []
            for result in settled:
                if isinstance(result, ExhibitionEvent):
                    events.append(result)
            if events:
                return events
    return []


async def _fetch_wechat_events() -> List[ExhibitionEvent]:
    events: List[ExhibitionEvent] = []
    if not WECHAT_EVENT_SOURCES:
        return events

    async with httpx.AsyncClient(timeout=15.0, follow_redirects=True, verify=False) as client:
        for source in WECHAT_EVENT_SOURCES:
            source_name = source.get("name", "wechat")
            url = source.get("url", "")
            if not url:
                continue
            museum = source.get("museum", "")
            city = source.get("city", "")
            try:
                resp = await client.get(url, headers=COMMON_HEADERS)
            except Exception:
                continue
            if resp.status_code != 200:
                continue
            content_type = resp.headers.get("content-type", "")
            if "json" in content_type:
                try:
                    payload = resp.json()
                    events.extend(_extract_events_from_json(payload, source_name, url))
                    continue
                except Exception:
                    pass
            events.extend(_extract_events_from_html(resp.text, source_name, url, museum, city))
    return events


def _event_overlap(
    event_start: date,
    event_end: date,
    query_start: Optional[date],
    query_end: Optional[date],
) -> bool:
    long_term = event_start == event_end
    effective_end = date.max if long_term else event_end
    if query_start and effective_end < query_start:
        return False
    if query_end and event_start > query_end:
        return False
    return True


def _filter_events(
    events: List[ExhibitionEvent],
    city: str = "",
    start_date: str = "",
    end_date: str = "",
    keyword: str = "",
) -> List[ExhibitionEvent]:
    query_start = _parse_iso_date(start_date) if start_date else None
    query_end = _parse_iso_date(end_date) if end_date else None
    city_kw = city.strip().lower()
    keyword_kw = keyword.strip().lower()

    filtered: List[ExhibitionEvent] = []
    for event in events:
        if city_kw:
            city_text = f"{event.city} {event.museum} {event.address}".lower()
            if city_kw not in city_text and city_kw != event.city_slug.lower():
                continue

        event_start = _parse_iso_date(event.start_date)
        event_end = _parse_iso_date(event.end_date)
        if event_start and event_end and (query_start or query_end):
            if not _event_overlap(event_start, event_end, query_start, query_end):
                continue

        if keyword_kw:
            haystack = " ".join([
                event.title,
                event.museum,
                event.city,
                event.address,
                " ".join(event.highlights),
                event.raw_excerpt,
            ]).lower()
            if keyword_kw not in haystack:
                continue

        filtered.append(event)
    return filtered


async def refresh_exhibition_events(force: bool = False) -> Dict[str, Any]:
    global _event_store, _event_last_refresh_ts, _event_last_error, _event_refresh_task

    _restore_event_store_from_json()

    if not force and _event_store and time.time() - _event_last_refresh_ts < EVENT_CACHE_TTL_SECONDS:
        return {
            "count": len(_event_store),
            "last_refresh": datetime.fromtimestamp(_event_last_refresh_ts).isoformat(),
            "error": _event_last_error,
        }

    if not force:
        if _event_store:
            _schedule_background_refresh()
            return {
                "count": len(_event_store),
                "last_refresh": datetime.fromtimestamp(_event_last_refresh_ts).isoformat() if _event_last_refresh_ts else "",
                "error": _event_last_error,
            }
        _schedule_background_refresh()
        return {
            "count": 0,
            "last_refresh": "",
            "error": _event_last_error or "展览数据正在后台初始化，请稍后重试",
        }

    events: List[ExhibitionEvent] = []
    errors: List[str] = []

    try:
        events.extend(await _fetch_icity_events())
    except Exception as exc:
        errors.append(f"icity: {exc}")

    try:
        events.extend(await _fetch_wechat_events())
    except Exception as exc:
        errors.append(f"wechat: {exc}")

    existing_events = list(_event_store) if _event_store else _load_events_from_json()
    if events:
        _event_store = merge_exhibition_events(existing_events, events)
        _persist_events(_event_store)
    elif existing_events:
        _event_store = existing_events
    _event_last_refresh_ts = time.time()
    _event_last_error = " | ".join(errors) if errors else ""
    _event_refresh_task = None

    return {
        "count": len(_event_store),
        "last_refresh": datetime.fromtimestamp(_event_last_refresh_ts).isoformat(),
        "error": _event_last_error,
    }


async def list_exhibition_events(
    city: str = "",
    start_date: str = "",
    end_date: str = "",
    keyword: str = "",
    order: str = "",
    page: int = 1,
    size: int = 20,
) -> Dict[str, Any]:
    base_events: List[ExhibitionEvent] = []
    if order:
        try:
            base_events = await _fetch_icity_events_by_order(order)
        except Exception:
            base_events = []
    if not base_events:
        await refresh_exhibition_events(force=True if order else False)
        await refresh_exhibition_events(force=False)
        base_events = _event_store

    filtered = _filter_events(
        base_events,
        city=city,
        start_date=start_date,
        end_date=end_date,
        keyword=keyword,
    )
    filtered = _sort_events_by_order(filtered, order)
    total = len(filtered)
    start_index = max(0, (page - 1) * size)
    end_index = start_index + size
    page_items = filtered[start_index:end_index]

    return {
        "items": [asdict(item) for item in page_items],
        "total": total,
        "page": page,
        "size": size,
        "last_refresh": datetime.fromtimestamp(_event_last_refresh_ts).isoformat() if _event_last_refresh_ts else "",
        "error": _event_last_error,
        "sources": {
            "icity": "https://art.icity.ly/events",
            "wechat_configured_count": len(WECHAT_EVENT_SOURCES),
        },
    }


async def get_exhibition_overview(
    city: str = "",
    start_date: str = "",
    end_date: str = "",
    keyword: str = "",
    event_limit: int = 1000,
) -> Dict[str, Any]:
    await refresh_exhibition_events(force=False)
    filtered = _filter_events(
        _event_store,
        city=city,
        start_date=start_date,
        end_date=end_date,
        keyword=keyword,
    )
    city_counter: Dict[str, int] = {}
    museum_counter: Dict[str, Dict[str, Any]] = {}
    for event in filtered:
        city_counter[event.city] = city_counter.get(event.city, 0) + 1
        mkey = f"{event.city}|{event.museum}|{event.address}"
        if mkey not in museum_counter:
            museum_counter[mkey] = {
                "city": event.city,
                "city_slug": event.city_slug,
                "museum": event.museum,
                "address": event.address,
                "event_count": 0,
            }
        museum_counter[mkey]["event_count"] += 1
    cities = sorted(
        [{"city": c, "event_count": n} for c, n in city_counter.items()],
        key=lambda item: item["event_count"],
        reverse=True,
    )
    museums = sorted(
        list(museum_counter.values()),
        key=lambda item: item["event_count"],
        reverse=True,
    )
    safe_limit = max(1, min(event_limit, 5000))
    return {
        "cities": cities,
        "museums": museums,
        "events": [asdict(item) for item in filtered[:safe_limit]],
        "events_total": len(filtered),
        "events_returned": min(len(filtered), safe_limit),
        "total": len(filtered),
        "last_refresh": datetime.fromtimestamp(_event_last_refresh_ts).isoformat() if _event_last_refresh_ts else "",
    }

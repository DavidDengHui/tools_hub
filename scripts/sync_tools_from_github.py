#!/usr/bin/env python3
from __future__ import annotations

import argparse
import copy
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

import requests

DEFAULT_OWNER = "DavidDengHui"
DEFAULT_REPO = "tools_hub"
JSON_BLOCK = re.compile(r"```json\s*(.*?)```", re.IGNORECASE | re.DOTALL)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="从 GitHub TOOLS_LIST Issue 评论同步 tools.json")
    parser.add_argument("--owner", default=DEFAULT_OWNER)
    parser.add_argument("--repo", default=DEFAULT_REPO)
    parser.add_argument("--issue-number", type=int, default=int(os.environ.get("GITHUB_TOOLS_LIST_ISSUE") or "1"))
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "dist" / "tools.json")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true", help="写入 tools.json（默认行为）")
    mode.add_argument("--check", action="store_true", help="只校验，不写入")
    args = parser.parse_args()
    if not args.issue_number:
        parser.error("请提供 --issue-number 或设置 GITEE_TOOLS_LIST_ISSUE")
    return args


def fetch_comments(owner: str, repo: str, issue_number: int) -> list[dict[str, Any]]:
    token = os.environ.get("GITHUB_TOKEN")
    comments: list[dict[str, Any]] = []
    page = 1
    headers = {"Accept": "application/vnd.github+json"}
    if token:
        headers["Authorization"] = "Bearer " + token
        api_base = "https://api.github.com"
    else:
        api_base = "https://cdn.gh-proxy.org/https://api.github.com"
    while True:
        params: dict[str, Any] = {"page": page, "per_page": 100}
        url = f"{api_base}/repos/{owner}/{repo}/issues/{issue_number}/comments"
        response = requests.get(url, headers=headers, params=params, timeout=30)
        if response.status_code != 200:
            raise RuntimeError(f"GitHub API 返回 HTTP {response.status_code}")
        batch = response.json()
        if not isinstance(batch, list):
            raise RuntimeError("GitHub API 响应格式不正确")
        comments.extend(batch)
        if len(batch) < 100:
            return comments
        page += 1


def extract_json(body: str) -> Any | None:
    raw = str(body or "").strip()
    if not raw.lower().startswith("```json") and not raw.startswith(("{", "[")):
        return None
    blocks = JSON_BLOCK.findall(raw)
    candidates = blocks if blocks else [body or ""]
    for candidate in candidates:
        try:
            return json.loads(candidate.strip())
        except json.JSONDecodeError:
            continue
    return None


def extract_source_url(body: str) -> str | None:
    raw = str(body or "").strip().strip("`")
    if not raw.startswith("https://"):
        return None
    return raw


def fetch_json_url(url: str) -> Any:
    candidates = [url]
    parsed = requests.utils.urlparse(url)
    if parsed.hostname == "raw.githubusercontent.com":
        parts = [part for part in parsed.path.split("/") if part]
        if len(parts) >= 4:
            candidates.append(f"https://cdn.jsdelivr.net/gh/{parts[0]}/{parts[1]}@{parts[2]}/" + "/".join(parts[3:]))
    last_error = None
    for candidate in candidates:
        try:
            response = requests.get(candidate, timeout=20)
            response.raise_for_status()
            if len(response.content) > 2_000_000:
                raise ValueError("软件源内容过大")
            return response.json()
        except (requests.RequestException, ValueError) as error:
            last_error = error
    raise last_error or ValueError("软件源地址读取失败")


def normalize_altstore(source: dict[str, Any]) -> list[dict[str, Any]]:
    tools = []
    for app in source.get("apps", []):
        versions = sorted(app.get("versions", []), key=lambda item: str(item.get("date", "")), reverse=True)
        latest = versions[0] if versions else {}
        tool_id = str(app.get("identifier") or app.get("bundleIdentifier") or app.get("name") or "").strip()
        if not tool_id:
            continue
        license_notes = [
            "；".join(filter(None, ["需要授权" if version.get("requiresLicense") else "", version.get("trialNote") or ""]))
            for version in versions
        ]
        license_notes = [note for note in license_notes if note]
        tools.append({
            "id": tool_id,
            "name": app.get("name") or tool_id,
            "category": "AltStore 软件源",
            "tagline": app.get("subtitle") or latest.get("tagline") or source.get("subtitle") or "来自 AltStore 软件源",
            "description": latest.get("localizedDescription") or latest.get("description") or app.get("localizedDescription") or app.get("description") or source.get("description") or source.get("subtitle") or "",
            "version": latest.get("version", ""),
            "updated": latest.get("date", ""),
            "platforms": ["iOS", "iPadOS"],
            "accent": app.get("tintColor") or source.get("tintColor") or "#2563eb",
            "iconURL": app.get("iconURL") or source.get("iconURL") or "",
            "developerName": app.get("developerName", ""),
            "minOSVersion": latest.get("minOSVersion") or app.get("minOSVersion", ""),
            "permissions": app.get("permissions", []),
            "sourceName": source.get("name", "AltStore 软件源"),
            "sourceDescription": source.get("description", ""),
            "sourceWebsite": source.get("website", ""),
            "sourceNews": source.get("news", []),
            "kind": "altstore",
            "altstore": app,
            "altstoreSource": source,
            "downloads": [{
                "label": "下载 v" + str(latest.get("version", "最新版")),
                "detail": latest.get("minOSVersion", ""),
                "file": latest.get("downloadURL", ""),
                "size": latest.get("size", "")
            }] if latest.get("downloadURL") else [],
            "features": [],
            "steps": ["在 AltStore 中添加该软件源。", "选择此应用并下载最新版本。"],
            "requirements": [latest.get("minOSVersion", "支持 AltStore 的 iOS/iPadOS 设备")] + ([license_notes[0]] if license_notes else []),
            "changelog": [{
                "version": version.get("version", ""),
                "date": version.get("date", ""),
                "text": version.get("localizedDescription") or version.get("description") or version.get("releaseNotes", ""),
                "meta": " · ".join(filter(None, [
                    "Build " + str(version["buildVersion"]) if version.get("buildVersion") else "",
                    version.get("systemImage") or "",
                    "需要授权" if version.get("requiresLicense") else "免费版",
                    version.get("trialNote") or ""
                ]))
            } for version in versions]
        })
    return tools


def proxy_github_url(value: Any) -> str:
    url = str(value or "").strip()
    if re.match(r"^https://(?:raw\.githubusercontent\.com|github\.com)/", url, re.IGNORECASE):
        return "https://cdn.gh-proxy.org/" + url
    return url


def proxy_tool_item(item: dict[str, Any]) -> dict[str, Any]:
    result = copy.deepcopy(item)
    for key in ("iconURL", "sourceWebsite", "page"):
        if result.get(key):
            result[key] = proxy_github_url(result[key])
    if isinstance(result.get("downloads"), list):
        for download in result["downloads"]:
            if isinstance(download, dict):
                download["file"] = proxy_github_url(download.get("file"))
    if isinstance(result.get("downloadVersions"), list):
        for entry in result["downloadVersions"]:
            if isinstance(entry, dict) and isinstance(entry.get("downloads"), list):
                for download in entry["downloads"]:
                    if isinstance(download, dict):
                        download["file"] = proxy_github_url(download.get("file"))
    altstore = result.get("altstore")
    if isinstance(altstore, dict):
        altstore["iconURL"] = proxy_github_url(altstore.get("iconURL"))
        if isinstance(altstore.get("versions"), list):
            for version in altstore["versions"]:
                if isinstance(version, dict):
                    version["downloadURL"] = proxy_github_url(version.get("downloadURL"))
    return result


def is_plain_object(value: Any) -> bool:
    return isinstance(value, dict)


def merge_named_items(existing: Any, incoming: Any, key: str, sort_by_date: bool) -> list[dict[str, Any]]:
    items: dict[str, dict[str, Any]] = {}

    def add(item: Any) -> None:
        if not is_plain_object(item):
            return
        identity = str(item.get(key) or item.get("label") or item.get("file") or item.get("date") or json.dumps(item, ensure_ascii=False, sort_keys=True))
        items[identity] = item

    if isinstance(existing, list):
        for item in existing:
            add(item)
    if isinstance(incoming, list):
        for item in incoming:
            add(item)
    result = list(items.values())
    if sort_by_date:
        result.sort(key=lambda item: str(item.get("date", "")), reverse=True)
    return result


def merge_altstore_source(existing: Any, incoming: dict[str, Any]) -> dict[str, Any]:
    result = {**(existing if is_plain_object(existing) else {}), **incoming}
    if isinstance(incoming.get("apps"), list):
        apps: dict[str, dict[str, Any]] = {}

        def add(app: Any) -> None:
            if not is_plain_object(app):
                return
            identity = str(app.get("bundleIdentifier") or app.get("identifier") or app.get("name") or json.dumps(app, ensure_ascii=False, sort_keys=True))
            previous = apps.get(identity)
            merged = {**(previous or {}), **app}
            if previous and isinstance(app.get("versions"), list):
                merged["versions"] = merge_named_items(previous.get("versions"), app["versions"], "version", True)
            apps[identity] = merged

        if is_plain_object(existing) and isinstance(existing.get("apps"), list):
            for app in existing["apps"]:
                add(app)
        for app in incoming["apps"]:
            add(app)
        result["apps"] = list(apps.values())
    return result


def merge_tool_item(existing: Any, incoming: Any) -> Any:
    if not is_plain_object(existing) or not is_plain_object(incoming):
        return incoming
    result = copy.deepcopy(existing)
    for key, value in incoming.items():
        if value is None:
            continue
        if key in ("changelog", "downloadVersions"):
            result[key] = merge_named_items(existing.get(key), value, "version", True)
        elif key == "downloads":
            result[key] = copy.deepcopy(value) if existing.get("kind") == "altstore" or incoming.get("kind") == "altstore" else merge_named_items(existing.get(key), value, "label", False)
        elif key == "altstoreSource" and is_plain_object(value):
            result[key] = merge_altstore_source(existing.get(key), value)
        elif key == "altstore" and is_plain_object(value):
            result["altstore"] = merge_tool_item(existing.get("altstore", {}), value)
            if isinstance(value.get("versions"), list):
                result["altstore"]["versions"] = merge_named_items(existing.get("altstore", {}).get("versions"), value["versions"], "version", True)
        elif is_plain_object(value) and is_plain_object(existing.get(key)):
            result[key] = merge_tool_item(existing[key], value)
        else:
            result[key] = copy.deepcopy(value)
    if existing.get("kind") == "altstore" or incoming.get("kind") == "altstore":
        incoming_news = incoming.get("sourceNews") if isinstance(incoming.get("sourceNews"), list) else []
        existing_news = existing.get("sourceNews") if isinstance(existing.get("sourceNews"), list) else []
        news = incoming_news or existing_news
        if news:
            result["sourceNews"] = copy.deepcopy(news)
            if is_plain_object(result.get("altstoreSource")):
                result["altstoreSource"]["news"] = copy.deepcopy(news)
    return result


def normalize_payload(value: Any) -> Any:
    if isinstance(value, dict) and isinstance(value.get("apps"), list):
        return [proxy_tool_item(item) for item in normalize_altstore(value)]
    if isinstance(value, dict) and isinstance(value.get("tools"), list):
        return [proxy_tool_item(item) for item in value["tools"]]
    if isinstance(value, list):
        return [proxy_tool_item(item) for item in value]
    if isinstance(value, dict) and value.get("id"):
        return [proxy_tool_item(value)]
    return value


def validate_tools(value: Any) -> list[dict[str, Any]]:
    if isinstance(value, dict):
        value = value.get("tools")
    if not isinstance(value, list) or not value:
        raise ValueError("JSON 必须是非空工具数组")
    seen: set[str] = set()
    for index, item in enumerate(value, start=1):
        if not isinstance(item, dict):
            raise ValueError(f"第 {index} 项不是对象")
        tool_id = str(item.get("id", "")).strip()
        if not tool_id:
            raise ValueError(f"第 {index} 项缺少 id")
        if tool_id in seen:
            raise ValueError(f"重复 id：{tool_id}")
        seen.add(tool_id)
    return value


def validate_merged_tools(tools: list[dict[str, Any]]) -> None:
    for item in tools:
        tool_id = str(item.get("id", ""))
        if not str(item.get("name", "")).strip():
            raise ValueError(f"{tool_id} 缺少 name")
        if not isinstance(item.get("downloads"), list) or not item["downloads"]:
            raise ValueError(f"{tool_id} 缺少 downloads")


def main() -> int:
    args = parse_args()
    comments = fetch_comments(args.owner, args.repo, args.issue_number)
    merged: dict[str, dict[str, Any]] = {}
    source_comment_ids = []
    for comment in comments:
        try:
            body = str(comment.get("body", ""))
            payload = extract_json(body)
            if payload is None:
                source_url = extract_source_url(body)
                if not source_url:
                    continue
                payload = fetch_json_url(source_url)
            tools = validate_tools(normalize_payload(payload))
        except (ValueError, requests.RequestException):
            continue
        source_comment_ids.append(str(comment.get("id")))
        for item in tools:
            tool_id = str(item["id"])
            merged[tool_id] = merge_tool_item(merged.get(tool_id), item)
    if not merged:
        raise RuntimeError("GitHub TOOLS_LIST 评论中没有通过校验的完整 JSON 工具数组、AltStore 软件源或软件源地址")
    tools = list(merged.values())
    validate_merged_tools(tools)
    if args.check:
        print(f"校验通过：{len(source_comment_ids)} 条有效评论，合并后共 {len(tools)} 个工具")
        return 0
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(tools, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"已从 {len(source_comment_ids)} 条评论同步 {len(tools)} 个工具到 {args.output}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"同步失败：{error}", file=sys.stderr)
        raise SystemExit(1)

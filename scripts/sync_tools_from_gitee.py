#!/usr/bin/env python3
from __future__ import annotations

import argparse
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
    parser = argparse.ArgumentParser(description="从 Gitee TOOLS_LIST Issue 评论同步 tools.json")
    parser.add_argument("--owner", default=DEFAULT_OWNER)
    parser.add_argument("--repo", default=DEFAULT_REPO)
    parser.add_argument("--issue-number", type=int, default=int(os.environ.get("GITEE_TOOLS_LIST_ISSUE", "0")) or None)
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parents[1] / "dist" / "tools.json")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true", help="写入 tools.json（默认行为）")
    mode.add_argument("--check", action="store_true", help="只校验，不写入")
    args = parser.parse_args()
    if not args.issue_number:
        parser.error("请提供 --issue-number 或设置 GITEE_TOOLS_LIST_ISSUE")
    return args


def fetch_comments(owner: str, repo: str, issue_number: int) -> list[dict[str, Any]]:
    token = os.environ.get("GITEE_ACCESS_TOKEN")
    comments: list[dict[str, Any]] = []
    page = 1
    while True:
        params: dict[str, Any] = {"page": page, "per_page": 100}
        if token:
            params["access_token"] = token
        url = f"https://gitee.com/api/v5/repos/{owner}/{repo}/issues/{issue_number}/comments"
        response = requests.get(url, params=params, timeout=30)
        if response.status_code != 200:
            raise RuntimeError(f"Gitee API 返回 HTTP {response.status_code}")
        batch = response.json()
        if not isinstance(batch, list):
            raise RuntimeError("Gitee API 响应格式不正确")
        comments.extend(batch)
        if len(batch) < 100:
            return comments
        page += 1


def extract_json(body: str) -> Any | None:
    blocks = JSON_BLOCK.findall(body or "")
    candidates = blocks if blocks else [body or ""]
    for candidate in candidates:
        try:
            return json.loads(candidate.strip())
        except json.JSONDecodeError:
            continue
    return None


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
        name = str(item.get("name", "")).strip()
        downloads = item.get("downloads")
        if not tool_id or not name:
            raise ValueError(f"第 {index} 项缺少 id 或 name")
        if tool_id in seen:
            raise ValueError(f"重复 id：{tool_id}")
        if not isinstance(downloads, list) or not downloads:
            raise ValueError(f"{tool_id} 缺少 downloads")
        seen.add(tool_id)
    return value


def main() -> int:
    args = parse_args()
    comments = fetch_comments(args.owner, args.repo, args.issue_number)
    for comment in reversed(comments):
        try:
            tools = validate_tools(extract_json(str(comment.get("body", ""))))
        except ValueError:
            continue
        if args.check:
            print(f"校验通过：最新有效评论 {comment.get('id')}，共 {len(tools)} 个工具")
            return 0
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(tools, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"已从评论 {comment.get('id')} 同步 {len(tools)} 个工具到 {args.output}")
        return 0
    raise RuntimeError("TOOLS_LIST 评论中没有通过校验的完整 JSON 工具数组")


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"同步失败：{error}", file=sys.stderr)
        raise SystemExit(1)

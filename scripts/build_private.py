"""Encrypt private/posts/*.html into admin/posts.enc.json.

    python3 scripts/build_private.py                 # encrypt
    python3 scripts/build_private.py --restore       # write the posts back into private/posts/
    python3 scripts/build_private.py --new-password  # replace the password

private/ is git-ignored: never commit it. This repository is public.
"""
import argparse
import getpass
import html
import os
import pathlib
import re

import vault

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE = ROOT / "private" / "posts"
TARGET = ROOT / "admin" / "posts.enc.json"


def meta(text, name):
    match = re.search(rf'<meta name="{name}" content="([^"]*)"', text)
    return html.unescape(match.group(1)) if match else ""


def read_posts():
    posts = []
    for path in SOURCE.glob("*.html"):
        text = path.read_text(encoding="utf-8")
        title = re.search(r"<title>(.*?)</title>", text, re.S)
        posts.append({
            "id": path.stem,
            "title": html.unescape(title.group(1).strip()) if title else path.stem,
            "date": meta(text, "post-date"),
            "category": meta(text, "post-category"),
            "html": text,
        })
    return sorted(posts, key=lambda post: (post["date"], post["id"]), reverse=True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--restore", action="store_true")
    parser.add_argument("--new-password", action="store_true")
    args = parser.parse_args()

    password = os.environ.get("ADMIN_PASSWORD") or getpass.getpass("관리 페이지 비밀번호: ")

    if args.restore:
        SOURCE.mkdir(parents=True, exist_ok=True)
        for post in vault.decrypt_file(TARGET, "posts", password)["posts"]:
            path = SOURCE / f"{pathlib.Path(post['id']).name}.html"
            if path.exists():
                print(f"건너뜀 (이미 있음): {path.relative_to(ROOT)}")
                continue
            path.write_text(post["html"], encoding="utf-8")
            print(f"복원: {path.relative_to(ROOT)}")
        return

    vault.check_password(password)
    if TARGET.exists() and not args.new_password:
        vault.decrypt_file(TARGET, "posts", password)
    elif "ADMIN_PASSWORD" not in os.environ and getpass.getpass("한 번 더 입력: ") != password:
        raise SystemExit("비밀번호가 서로 다릅니다.")

    posts = read_posts()
    if not posts:
        raise SystemExit("private/posts/ 에 글이 없습니다. 다른 PC라면 --restore 를 먼저 실행하세요.")
    vault.encrypt_file(TARGET, "posts", {"posts": posts}, password)
    print(f"글 {len(posts)}개를 암호화했습니다: {TARGET.relative_to(ROOT)}")


if __name__ == "__main__":
    try:
        main()
    except vault.WrongPassword:
        raise SystemExit("기존 비밀번호와 다릅니다. 비밀번호를 바꾸려면 --new-password 를 붙이세요.")

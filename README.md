# SeunghwanByun.github.io

Personal research blog for GitHub Pages.

## Structure

- `index.html`: blog home and recent posts
- `about.html`: profile and current interests
- `research.html`: categorized paper notes and development posts
- `curriculum.html`: empty study roadmap and topic list
- `posts/`: individual blog posts
- `projects.html`: project notes
- `roadmap.html`: research and study plan
- `styles.css`: simple blog layout
- `assets/research-workspace.png`: small profile image

## Writing Posts

1. Add a new HTML file under `posts/`.
2. Link the post from `research.html`.
3. Add it to `index.html` if it should appear in Recent Posts.
4. Copy the `<section class="comments">` block and the `assets/comments.js` script tag from an existing post to enable giscus comments.

## Admin Page and Private Posts

`admin/` shows visitor stats and private posts after a password is entered. This repository is public, so only encrypted files (`admin/*.enc.json`) are committed.

1. Write a post as `private/posts/<name>.html` (git-ignored). Use inline styles and `data:` images; scripts do not run.
2. Run `python3 scripts/build_private.py` and commit `admin/posts.enc.json`.
3. The `ADMIN_PASSWORD` Actions secret must hold the same password. The visitor stats workflow uses it to update `admin/stats.enc.json`.

Open `index.html` in a browser or publish the repository with GitHub Pages.

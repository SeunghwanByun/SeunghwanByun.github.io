(function () {
  "use strict";
  // Everything shown here is decrypted in the browser. Stats contain strings chosen by
  // visitors (referrers), so always insert them with textContent, never as HTML.
  var $ = function (id) { return document.getElementById(id); };
  var stats = null, posts = null, days = 28;

  function el(tag, text, className) {
    var node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function svg(tag, attrs, text) {
    var node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.keys(attrs).forEach(function (key) { node.setAttribute(key, attrs[key]); });
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function bytes(text) {
    return Uint8Array.from(atob(text), function (c) { return c.charCodeAt(0); });
  }
  function format(number) { return number.toLocaleString("ko-KR"); }

  // Returns {state: "ok" | "missing" | "wrong", value}
  async function open(name, password) {
    var response = await fetch(name + ".enc.json", { cache: "no-store" });
    if (response.status === 404) return { state: "missing" };
    if (!response.ok) throw new Error("HTTP " + response.status);
    var box = await response.json();
    var encoder = new TextEncoder();
    var base = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveKey"]);
    var key = await crypto.subtle.deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt: bytes(box.salt), iterations: box.iterations },
      base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]
    );
    try {
      var plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: bytes(box.iv), additionalData: encoder.encode(name) }, key, bytes(box.data)
      );
      return { state: "ok", value: JSON.parse(new TextDecoder().decode(plain)) };
    } catch (error) {
      return { state: "wrong" };
    }
  }

  $("login").addEventListener("submit", async function (event) {
    event.preventDefault();
    var button = event.target.querySelector("button");
    if (!window.crypto || !crypto.subtle) { $("message").textContent = "HTTPS 주소로 열어 주세요."; return; }
    button.disabled = true;
    $("message").textContent = "여는 중…";
    try {
      var password = $("password").value;
      var results = await Promise.all([open("stats", password), open("posts", password)]);
      var states = results.map(function (result) { return result.state; });
      if (states.indexOf("ok") < 0) {
        $("message").textContent = states.indexOf("wrong") < 0 ? "아직 올라온 데이터가 없습니다." : "비밀번호가 맞지 않습니다.";
        return;
      }
      stats = results[0].value;
      posts = results[1].value;
      $("password").value = "";
      $("login").hidden = true;
      $("tabs").hidden = false;
      setupStats(states[0]);
      setupPosts(states[1]);
      show(stats ? "stats" : "posts");
    } catch (error) {
      $("message").textContent = "불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.";
    } finally {
      button.disabled = false;
    }
  });

  function show(name) {
    ["stats", "posts", "reader"].forEach(function (id) { $(id).hidden = id !== name; });
    document.querySelectorAll("[data-tab]").forEach(function (button) {
      button.setAttribute("aria-pressed", String(button.dataset.tab === name || (name === "reader" && button.dataset.tab === "posts")));
    });
    if (name === "stats" && stats) drawChart();
  }
  document.querySelectorAll("[data-tab]").forEach(function (button) {
    button.addEventListener("click", function () { show(button.dataset.tab); });
  });
  $("lock").addEventListener("click", function () { location.reload(); });
  $("back").addEventListener("click", function () { $("frame").removeAttribute("srcdoc"); show("posts"); });

  function setupPosts(state) {
    var list = $("post-list");
    if (!posts) {
      list.append(el("p", state === "wrong" ? "글이 다른 비밀번호로 암호화되어 있습니다." : "아직 비공개 글이 없습니다."));
      return;
    }
    posts.posts.forEach(function (post) {
      var button = el("button", undefined, "post-link");
      button.type = "button";
      button.append(el("strong", post.title), el("span", [post.date, post.category].filter(Boolean).join(" · ")));
      button.addEventListener("click", function () {
        $("frame").title = post.title;
        $("frame").srcdoc = post.html;
        show("reader");
      });
      list.append(button);
    });
  }

  function setupStats(state) {
    if (!stats) {
      $("stats-body").hidden = $("periods").hidden = true;
      $("stats-note").textContent = state === "wrong"
        ? "통계가 다른 비밀번호로 암호화되어 있습니다. GitHub의 ADMIN_PASSWORD를 확인하세요."
        : "아직 통계가 없습니다. GitHub Actions가 한 번 실행되면 표시됩니다.";
      return;
    }
    $("stats-note").textContent = "마지막 변동: " + new Date(stats.changedAt).toLocaleString("ko-KR") +
      " · Google Analytics 기준이며 최근 1~2일 숫자는 나중에 바뀔 수 있습니다.";
    document.querySelectorAll("[data-days]").forEach(function (button) {
      button.addEventListener("click", function () { days = Number(button.dataset.days); renderStats(); });
    });
    window.addEventListener("resize", function () { if (!$("stats").hidden) drawChart(); });
    renderStats();
  }

  function table(headers, rows) {
    var wrap = el("div", undefined, "table-scroll"), node = el("table"), head = el("tr"), body = el("tbody");
    var firstNumber = headers.length - (rows.numbers || 1);
    headers.forEach(function (text, i) { head.append(el("th", text, i >= firstNumber ? "num" : "")); });
    rows.forEach(function (row) {
      var line = el("tr");
      row.forEach(function (value, i) {
        line.append(i >= firstNumber ? el("td", format(value), "num") : el("td", value));
      });
      body.append(line);
    });
    if (!rows.length) { var empty = el("tr"), cell = el("td", "기록 없음"); cell.colSpan = headers.length; empty.append(cell); body.append(empty); }
    var thead = el("thead"); thead.append(head);
    node.append(thead, body); wrap.append(node);
    return wrap;
  }

  var MEDIUM = { "organic": "검색", "referral": "다른 사이트 링크", "(none)": "직접", "social": "소셜", "email": "이메일", "cpc": "광고" };
  var DEVICE = { desktop: "PC", mobile: "휴대폰", tablet: "태블릿" };
  function source(name) {
    if (name === "(direct)") return "직접 방문 또는 알 수 없음";
    return name === "(not set)" || !name ? "알 수 없음" : name;
  }
  function path(name) { return name === "(not set)" || !name ? "알 수 없음" : name; }

  function renderStats() {
    var data = stats.periods[days];
    document.querySelectorAll("[data-days]").forEach(function (button) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.days) === days));
    });
    $("totals").replaceChildren();
    ["방문자", "방문 횟수", "조회수"].forEach(function (label, i) {
      var box = el("div");
      box.append(el("dt", label), el("dd", format(data.totals[i])));
      $("totals").append(box);
    });
    var daily = stats.daily.slice(-days).reverse();
    daily.numbers = 3;
    $("daily").replaceChildren(table(["날짜", "방문자", "방문 횟수", "조회수"], daily));

    $("tables").replaceChildren();
    [
      ["유입 경로", ["출처", "종류", "방문"], data.sources.map(function (r) { return [source(r[0]), MEDIUM[r[1]] || r[1], r[2]]; })],
      ["들어온 링크 주소", ["이전 페이지", "조회"], data.referrers],
      ["처음 도착한 페이지", ["페이지", "출처", "방문"], data.landings.map(function (r) { return [path(r[0]), source(r[1]), r[2]]; })],
      ["많이 본 페이지", ["페이지", "조회"], data.pages],
      ["국가", ["국가", "방문자"], data.countries.map(function (r) { return [path(r[0]), r[1]]; })],
      ["기기", ["기기", "방문자"], data.devices.map(function (r) { return [DEVICE[r[0]] || r[0], r[1]]; })]
    ].forEach(function (item) {
      var section = el("section");
      section.append(el("h2", item[0]), table(item[1], item[2]));
      $("tables").append(section);
    });
    if (!$("stats").hidden) drawChart();
  }

  function drawChart() {
    var rows = stats.daily.slice(-days), box = $("chart");
    var width = box.clientWidth, height = 260, left = 40, right = 12, top = 12, bottom = 28;
    if (!width) return;
    var max = Math.max.apply(null, rows.map(function (r) { return Math.max(r[1], r[3]); }).concat(4));
    var power = Math.pow(10, Math.floor(Math.log10(max / 4)));
    var step = [1, 2, 5, 10].map(function (n) { return n * power; }).find(function (n) { return n * 4 >= max; });
    var x = function (i) { return left + i * (width - left - right) / (rows.length - 1); };
    var y = function (v) { return height - bottom - v / (step * 4) * (height - top - bottom); };
    var root = svg("svg", { viewBox: "0 0 " + width + " " + height, role: "img", "aria-label": "최근 " + days + "일 일별 방문자와 조회수. 숫자는 아래 표에 있습니다." });
    for (var t = 0; t <= 4; t++) {
      root.append(svg("line", { class: "rule", x1: left, x2: width - right, y1: y(t * step), y2: y(t * step) }));
      root.append(svg("text", { x: left - 8, y: y(t * step) + 4, "text-anchor": "end" }, format(t * step)));
    }
    var labels = Math.min(rows.length, width < 500 ? 4 : 7);
    for (var n = 0; n < labels; n++) {
      var at = Math.round(n * (rows.length - 1) / (labels - 1));
      root.append(svg("text", { x: x(at), y: height - 8, "text-anchor": n === 0 ? "start" : n === labels - 1 ? "end" : "middle" }, rows[at][0].slice(5).replace("-", "/")));
    }
    [[3, "var(--views)"], [1, "var(--users)"]].forEach(function (series) {
      var points = rows.map(function (r, i) { return x(i) + "," + y(r[series[0]]); }).join(" ");
      root.append(svg("polyline", { class: "line", points: points, style: "stroke:" + series[1] }));
    });
    var cursor = svg("line", { class: "rule", y1: top, y2: height - bottom, style: "stroke:var(--subtle)" });
    var dots = [[3, "var(--views)"], [1, "var(--users)"]].map(function (series) {
      return [series[0], svg("circle", { r: 4.5, style: "fill:" + series[1] + ";stroke:var(--paper);stroke-width:2" })];
    });
    root.append(cursor);
    dots.forEach(function (dot) { root.append(dot[1]); });
    function select(i) {
      cursor.setAttribute("x1", x(i)); cursor.setAttribute("x2", x(i));
      dots.forEach(function (dot) { dot[1].setAttribute("cx", x(i)); dot[1].setAttribute("cy", y(rows[i][dot[0]])); });
      $("readout").textContent = rows[i][0] + " · 방문자 " + format(rows[i][1]) + " · 조회수 " + format(rows[i][3]);
    }
    function move(event) {
      var ratio = (event.clientX - root.getBoundingClientRect().left - left) / (width - left - right);
      select(Math.max(0, Math.min(rows.length - 1, Math.round(ratio * (rows.length - 1)))));
    }
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerdown", move);
    box.replaceChildren(root);
    select(rows.length - 1);
  }
})();

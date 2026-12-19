/* Cookie choice and Google Analytics 4 with Consent Mode v2.
   Every storage type starts denied. gtag.js loads only after the visitor chooses Accept.
   The choice is kept in localStorage under "shecodesokc-consent". */
(function () {
  var KEY = "shecodesokc-consent";
  var ID = "G-QF1B5JXCW6";
  var w = window;
  w.dataLayer = w.dataLayer || [];
  function gtag() { w.dataLayer.push(arguments); }
  w.gtag = w.gtag || gtag;

  var DENIED = {
    ad_storage: "denied",
    analytics_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
    functionality_storage: "denied",
    personalization_storage: "denied",
    security_storage: "denied"
  };
  w.gtag("consent", "default", DENIED);

  function read() {
    try { var v = localStorage.getItem(KEY); return v === "granted" || v === "denied" ? v : null; } catch (e) { return null; }
  }
  function write(v) { try { localStorage.setItem(KEY, v); } catch (e) { /* The choice lasts for this page only. */ } }

  var loaded = false;
  function loadTag() {
    if (loaded || document.querySelector('script[data-shecodesokc-ga]')) { loaded = true; return; }
    loaded = true;
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://www.googletagmanager.com/gtag/js?id=" + ID;
    s.setAttribute("data-shecodesokc-ga", "");
    document.head.appendChild(s);
    w.gtag("js", new Date());
    w.gtag("config", ID);
  }
  function grant() {
    w.gtag("consent", "update", { analytics_storage: "granted" });
    loadTag();
  }
  function clearGaCookies() {
    var host = location.hostname;
    var domains = ["", host, "." + host];
    var parts = host.split(".");
    if (parts.length > 2) domains.push("." + parts.slice(-2).join("."));
    var names = document.cookie.split(";").map(function (c) { return c.split("=")[0].trim(); })
      .filter(function (n) { return n === "_ga" || n.indexOf("_ga_") === 0 || n === "_gid" || n === "_gat"; });
    names.forEach(function (n) {
      domains.forEach(function (d) {
        document.cookie = n + "=; Max-Age=0; path=/" + (d ? "; domain=" + d : "");
      });
    });
  }
  function revoke() {
    w.gtag("consent", "update", { analytics_storage: "denied", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied" });
    clearGaCookies();
  }

  w.shecodesokcConsent = {
    get: read,
    accept: function () { write("granted"); grant(); },
    decline: function () { var had = loaded; write("denied"); revoke(); if (had) location.reload(); }
  };
  if (read() === "granted") grant();
})();

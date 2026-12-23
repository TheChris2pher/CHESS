/* Fun Games With Friends – in-game ads (Google AdSense H5 Games Ads, Ad Placement API).
 *
 * HOW TO TURN ON: once Google has approved chris2pr.com for AdSense AND approved H5 Games Ads,
 * put your publisher id in CLIENT below (e.g. 'ca-pub-1234567890123456') and redeploy.
 * Until then every call does nothing and the game runs exactly as before.
 * Test with ?adtest in the URL (Google shows test ads only).
 *
 * AdSense rules this follows:
 *  - Only full-screen ads at natural breaks (page load before play, game over / end of round).
 *  - Never during play, never in the middle of a multiplayer round.
 *  - No banners inside the game screen (not allowed for game interfaces).
 *  - At most one ad every 2 minutes, none in the first 2 minutes of a visit (Google also limits frequency).
 *  - The game pauses and goes silent while an ad shows.
 */
(function () {
  var CLIENT = '';            // <- your AdSense publisher id goes here
  var MIN_GAP = 120000;       // 2 minutes between ads

  var on = /^ca-pub-\d{10,20}$/.test(CLIENT);
  var last = Date.now(), busy = false;
  var noop = function () {};

  if (on) {
    window.adsbygoogle = window.adsbygoogle || [];
    window.adBreak = window.adConfig = function (o) { window.adsbygoogle.push(o); };
    var s = document.createElement('script');
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(CLIENT);
    s.setAttribute('data-ad-frequency-hint', '120s');
    if (/[?&]adtest\b/.test(location.search)) s.setAttribute('data-adbreak-test', 'on');
    document.head.appendChild(s);
    window.adConfig({ preloadAdBreaks: 'on', sound: 'on' });
  }

  window.FGWF_ADS = {
    get on() { return on; },
    // The game sets these so it can pause and mute while an ad is on screen.
    hooks: { pause: noop, resume: noop },

    // Before the game UI starts (first visit to the page). Never blocks the game.
    preroll: function (done) {
      done = done || noop;
      if (!on) { done(); return; }
      window.adBreak({ type: 'preroll', adBreakDone: function () { done(); } });
    },

    // Full-screen ad at a natural break (game over, end of a round). done() always runs, ad or not.
    breakAd: function (name, done) {
      done = done || noop;
      if (!on || busy || Date.now() - last < MIN_GAP) { done(); return; }
      busy = true;
      var h = this.hooks;
      window.adBreak({
        type: 'next',
        name: name || 'break',
        beforeAd: function () { try { h.pause(); } catch (e) {} },
        afterAd: function () { try { h.resume(); } catch (e) {} },
        adBreakDone: function (info) {
          busy = false;
          if (info && info.breakStatus === 'viewed') last = Date.now();
          done();
        }
      });
    }
  };
})();

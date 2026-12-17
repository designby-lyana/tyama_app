// Логотип «онвоношо» (17.12.2026).
// Полотно поки малює старий знак «т[я]ма» з aria-label="тяма". Цей файл підміняє його
// на новий щоразу, коли екран з'являється, тож screens.js можна далі класти поверх без змін.
// Коли на полотні буде новий логотип, файл можна прибрати.
(function () {
  var PLATE = 'display:inline-block;background:#FFE14D;padding:0 0.06em;border-radius:0.08em;transform:rotate(-3deg)';
  var HTML = '<span style="' + PLATE + '">он</span>воношо';

  function swap(root) {
    if (!root || !root.querySelectorAll) return;
    var list = root.querySelectorAll('[aria-label="тяма"]');
    for (var i = 0; i < list.length; i++) {
      list[i].setAttribute('aria-label', 'онвоношо');
      list[i].innerHTML = HTML;
    }
  }

  function start() {
    swap(document);
    new MutationObserver(function (records) {
      for (var i = 0; i < records.length; i++) {
        var added = records[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var n = added[j];
          if (n.nodeType !== 1) continue;
          if (n.getAttribute('aria-label') === 'тяма') swap(n.parentNode); else swap(n);
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  }

  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

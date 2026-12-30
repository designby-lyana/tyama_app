// Екрани входу поштою. Не з полотна: додано для справжньої реєстрації (14.12.2026).
// Стиль скопійовано з «0а. Створімо акаунт». Логіку дій виконує backend.js.

(function () {
  const HEAD = function (title, step) {
    return '<div style="display: flex; align-items: center; gap: 8px">' +
      '<a href="{{back}}" aria-label="Назад" style="width: 44px; height: 44px; border-radius: 999px; display: flex; align-items: center; justify-content: center; color: #15171C">' +
      '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></a>' +
      '<div style="flex: 1; font-size: 16px; font-weight: 600">' + title + '</div>' +
      (step ? '<div style="font-size: 14px; color: #5A5D66; font-weight: 500">' + step + '</div>' : '') +
      '</div>';
  };
  const WRAP = 'width: 390px; height: 844px; box-sizing: border-box; background: #F6F5F1; color: #15171C; font-family: Onest, system-ui, sans-serif; padding: 56px 16px 32px; display: flex; flex-direction: column; gap: 20px';
  const H1 = 'margin: 0; font-size: 28px; line-height: 34px; font-weight: 700; letter-spacing: -0.02em';
  const SUB = 'margin: 0; font-size: 16px; line-height: 24px; color: #5A5D66';
  const INPUT = 'height: 52px; border-radius: 14px; border: 1.5px solid #8A8D95; background: #FFFFFF; padding: 0 14px; font: 400 16px Onest, system-ui, sans-serif; color: #15171C; box-sizing: border-box; width: 100%';
  const PRIMARY = 'height: 52px; border-radius: 999px; background: #15171C; color: #FFFFFF; text-decoration: none; display: flex; align-items: center; justify-content: center; font-size: 17px; font-weight: 600';
  const LINK = 'align-self: center; min-height: 44px; display: flex; align-items: center; font-size: 15px; font-weight: 600';

  SCREENS.push({
    id: 'EmailEntry', title: '0а1. Пошта для входу',
    props: { mode: { editor: 'enum', options: ['Новий акаунт', 'Вхід'], default: 'Новий акаунт' } },
    template:
      '<div style="' + WRAP + '">' + HEAD('{{head}}', '{{step}}') +
      '<div style="display: flex; flex-direction: column; gap: 8px"><h1 style="' + H1 + '">{{title}}</h1>' +
      '<p style="' + SUB + '">Надішлемо код на пошту. Пароль не потрібен.</p></div>' +
      '<div style="display: flex; flex-direction: column; gap: 10px">' +
      '<label for="login-mail" style="font-size: 15px; font-weight: 700">Твоя пошта</label>' +
      '<input id="login-mail" type="email" inputmode="email" autocomplete="email" autocapitalize="off" placeholder="ty@example.com" style="' + INPUT + '">' +
      '<p style="margin: 0; font-size: 14px; line-height: 20px; color: #5A5D66">Пошту бачить лише онвоношо. Вона потрібна, щоб увійти з іншого телефона.</p></div>' +
      '<div style="flex: 1"></div>' +
      '<a href="V2-CodeEntry.dc.html" style="' + PRIMARY + '">Надіслати код</a></div>',
    make: function (DCLogic) {
      return class extends DCLogic {
        renderVals() {
          const login = this.props.mode === 'Вхід';
          return {
            head: login ? 'Вхід' : 'Новий акаунт', step: login ? '' : 'Крок 1\u00a0/\u00a03',
            title: login ? 'Увійдімо' : 'Яка в тебе пошта?',
            back: login ? 'V2-Welcome.dc.html' : 'V2-Signup.dc.html'
          };
        }
      };
    }
  });

  SCREENS.push({
    id: 'CodeEntry', title: '0а2. Посилання або код із пошти', props: {},
    template:
      '<div style="' + WRAP + '">' + HEAD('Лист із пошти', '') +
      '<div style="display: flex; flex-direction: column; gap: 8px"><h1 style="' + H1 + '">Перевір пошту</h1>' +
      '<p style="' + SUB + '">Лист пішов на <b style="color: #15171C; font-weight: 600" data-slot="email"></b>. Натисни в ньому посилання — або введи код, якщо він є в листі. Листа немає? Глянь у «Спам».</p></div>' +
      '<input id="login-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" placeholder="123456" aria-label="Код із листа" style="' + INPUT + '; font-size: 24px; letter-spacing: 0.3em; text-align: center; font-weight: 600">' +
      '<div style="flex: 1"></div>' +
      '<div style="display: flex; flex-direction: column; gap: 12px">' +
      '<a href="V2-Age.dc.html" style="' + PRIMARY + '">Увійти</a>' +
      '<a href="V2-CodeEntry.dc.html" style="' + LINK + '">Надіслати код ще раз</a>' +
      '<a href="V2-EmailEntry.dc.html" style="' + LINK + '; margin-top: -12px">Інша пошта</a></div></div>',
    make: function (DCLogic) {
      return class extends DCLogic { renderVals() { return { back: 'V2-EmailEntry.dc.html' }; } };
    }
  });
})();

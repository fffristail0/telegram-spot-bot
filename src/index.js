import { Telegraf, Markup } from 'telegraf';
import LocalSession from 'telegraf-session-local';
import { SpotService } from './services/SpotService.js';
import { Firebase } from './db/Firebase.js';
import { savePhotoLocally } from './services/FileService.js';
import { config } from './config/config.js';

(async () => {
  try {
    Firebase.init();
    const bot = new Telegraf(config.botToken);
    const spotService = new SpotService();

    const localSession = new LocalSession({ database: 'session_db.json' });
    bot.use(localSession.middleware());

    // =========================
    // Команды
    // =========================
    bot.start((ctx) =>
      ctx.reply(
        '👋 Привет! Используй /addspot для добавления спота или /listspots для просмотра'
      )
    );

    bot.command('addspot', (ctx) => {
      ctx.session.awaitingSpot = true;
      ctx.session.awaitingLocation = false;
      ctx.reply('Введите название спота:');
    });

    bot.command('listspots', async (ctx) => {
        const spots = await spotService.getSpotsByUser(ctx.from.id);
        if (!spots.length) return ctx.reply('У вас пока нет спотов.');
      
        for (const [i, s] of spots.entries()) {
          let locText = '';
          if (s.location) {
            const yandexLink = `https://yandex.ru/maps/?pt=${s.location.longitude},${s.location.latitude}&z=14&l=map`;
            locText =  (`[открыть в Яндекс.Картах](${yandexLink})`);
          }
      
          const caption = `${i + 1}. ${s.name}${locText}`;
      
          const inlineKeyboard = {
            reply_markup: {
              inline_keyboard: [
                [{ text: '🗑 Удалить', callback_data: `delete_${s.id}` }],
              ],
            },
            parse_mode: 'Markdown',
          };
      
          if (s.photoPath) {
            await ctx.replyWithPhoto({ source: s.photoPath }, { ...inlineKeyboard, caption });
          } else {
            await ctx.replyWithMarkdown(caption, inlineKeyboard);
          }
        }
      });

    // =========================
    // Обработка текста
    // =========================
    bot.on('text', async (ctx) => {
      const text = ctx.message.text;
      if (text.startsWith('/')) return;

      if (ctx.session.awaitingSpot) {
        ctx.session.newSpotName = text;
        ctx.session.awaitingSpot = false;
        ctx.session.awaitingLocation = true;

        return ctx.reply(
          'Отправьте геолокацию спота через кнопку или напишите "Пропустить"',
          Markup.keyboard([
            [{ text: 'Отправить локацию', request_location: true }],
            ['Пропустить']
          ]).resize()
        );
      }

      if (ctx.session.awaitingLocation) {
        try {
          if (text === 'Пропустить') {
            const docRef = await spotService.addSpot(ctx.from.id, ctx.session.newSpotName, null);
            ctx.session.newSpotId = docRef.id;
            await ctx.reply(`✅ Спот "${ctx.session.newSpotName}" добавлен без локации`);

            // Ждём фото
            ctx.session.awaitingPhoto = true;
            await ctx.reply('📷 Теперь вы можете отправить фото для этого спота или пропустить');

          } else {
            return ctx.reply(
              'Пожалуйста, отправьте геолокацию через кнопку или нажмите "Пропустить"'
            );
          }
        } catch (err) {
          console.error('Ошибка добавления спота:', err);
          await ctx.reply('❌ Не удалось добавить спот.');
        } finally {
          ctx.session.awaitingLocation = false;
          ctx.session.newSpotName = null;
        }
      }
    });

    // =========================
    // Обработка локации
    // =========================
    bot.on('location', async (ctx) => {
      if (!ctx.session.awaitingLocation) return;
      try {
        const docRef = await spotService.addSpot(ctx.from.id, ctx.session.newSpotName, ctx.message.location);
        ctx.session.newSpotId = docRef.id;
        await ctx.reply(`✅ Спот "${ctx.session.newSpotName}" с локацией добавлен!`);

        // Ждём фото
        ctx.session.awaitingPhoto = true;
        await ctx.reply('📷 Теперь вы можете отправить фото для этого спота или пропустить');
    } catch (err) {
        console.error('Ошибка добавления спота:', err);
        await ctx.reply('❌ Не удалось добавить спот.');
      } finally {
        ctx.session.awaitingLocation = false;
        ctx.session.newSpotName = null;
      }
    });

    // =========================
    // Обработка фото
    // =========================
    bot.on('photo', async (ctx) => {
      if (!ctx.session.awaitingPhoto || !ctx.session.newSpotId) return;

      const fileId = ctx.message.photo.pop().file_id;
      const fileLink = await ctx.telegram.getFileLink(fileId);

      try {
        const localPath = await savePhotoLocally(fileLink.href, ctx.from.id);
        await spotService.addPhotoToSpot(ctx.session.newSpotId, localPath);

        await ctx.reply(`✅ Фото добавлено к споту!\nФайл сохранён: ${localPath}`);

        // Сбрасываем флаг ожидания фото
        ctx.session.awaitingPhoto = false;
        ctx.session.newSpotId = null;

      } catch (err) {
        console.error('Ошибка сохранения фото:', err);
        ctx.reply('❌ Не удалось сохранить фото.');
      }
    });

    bot.on('callback_query', async (ctx) => {
        const data = ctx.callbackQuery && ctx.callbackQuery.data;
        if (!data) return;
      
        try {
          if (data.startsWith('delete_')) {
            const spotId = data.split('delete_')[1];
      
            // 1) удаляем спот и локальный файл через сервис
            const result = await spotService.deleteSpot(spotId);
      
            // 2) удаляем сообщение в чате (в котором была кнопка)
            // callbackQuery.message содержит { message_id, chat: { id: ... } }
            try {
              await ctx.deleteMessage(); // удаляет сообщение, к которому привязана кнопка
            } catch (delErr) {
              // Возможно уже удалено или у бота нет прав — логируем
              console.warn('Не удалось удалить сообщение в чате:', delErr.message);
              // как fallback можно отредактировать сообщение:
              try {
                // Если сообщение — фото с подписью, попробуем отредактировать подпись
                if (ctx.callbackQuery.message && ctx.callbackQuery.message.message_id) {
                  await ctx.editMessageCaption('✅ Спот удалён');
                }
              } catch (editErr) {
                console.warn('Не удалось отредактировать сообщение:', editErr.message);
              }
            }
      
            // 3) Ответ пользователю в виде всплывающего уведомления
            if (result.deleted) {
              await ctx.answerCbQuery('Спот удалён');
            } else {
              await ctx.answerCbQuery('Спот не найден');
            }
          }
        } catch (err) {
          console.error('Ошибка при обработке callback_query:', err);
          // Нельзя оставлять callback без ответа — Telegram ждёт answerCbQuery
          try {
            await ctx.answerCbQuery('Ошибка при удалении спота');
          } catch (e) {
            console.error('Ошибка при answerCbQuery:', e);
          }
        }
      });

    // =========================
    // Запуск бота
    // =========================
    await bot.launch();
    console.log('🤖 Bot запущен');

  } catch (err) {
    console.error('❌ Ошибка запуска:', err);
  }
})();
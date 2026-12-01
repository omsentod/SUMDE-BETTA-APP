import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import {
  getTelegramConfig,
  answerCallbackQuery,
  updateTelegramDropMessage,
  callTelegramApi,
  broadcastLiveRecap,
  buildTelegramCartPayload,
  getTelegramBotUsername,
} from '@/lib/telegram';

export const dynamic = 'force-dynamic';

async function getActiveTelegramCart(txOrPrisma, tgId, now = new Date()) {
  return txOrPrisma.product.findMany({
    where: {
      bookedTelegramId: String(tgId),
      isDailyDrop: true,
      isSold: false,
      bookedUntil: { gt: now },
      OR: [{ dropExpiresAt: null }, { dropExpiresAt: { gt: now } }],
    },
    orderBy: [{ dropNumber: 'asc' }, { updatedAt: 'asc' }],
  });
}

export async function POST(request) {
  try {
    const { secret } = getTelegramConfig();

    // Verifikasi Secret Token jika dikonfigurasi di .env
    if (secret) {
      const headerSecret = request.headers.get('x-telegram-bot-api-secret-token');
      if (headerSecret !== secret) {
        return NextResponse.json({ error: 'Unauthorized secret token.' }, { status: 403 });
      }
    }

    const update = await request.json();

    // 0. Tangani Pesan Private Chat (/start, /keranjang, /cart) untuk kirim ringkasan keranjang
    if (update.message && update.message.chat?.type === 'private' && update.message.from) {
      const text = (update.message.text || '').trim();
      if (/^\/(start|keranjang|cart)\b/i.test(text)) {
        const tgId = String(update.message.from.id);
        const buyerDisplay = update.message.from.username || update.message.from.first_name || 'Pembeli';
        const myProducts = await getActiveTelegramCart(prisma, tgId);
        const cartMsg = buildTelegramCartPayload(myProducts, buyerDisplay, tgId);

        await callTelegramApi('sendMessage', {
          chat_id: update.message.chat.id,
          text: cartMsg.text,
          parse_mode: 'Markdown',
          reply_markup: cartMsg.reply_markup,
        });
      }
      return NextResponse.json({ ok: true });
    }

    // 1. Tangani Klik Tombol (Callback Query)
    if (update.callback_query) {
      const { id: queryId, from, data, message } = update.callback_query;
      const chatId = message?.chat?.id;
      const buyerDisplay = from.username || from.first_name || 'Pembeli';

      if (!data) {
        await answerCallbackQuery(queryId, 'Aksi tidak valid.');
        return NextResponse.json({ ok: true });
      }

      // Kasus tombol info (SOLD / BOOKED / EXPIRED)
      if (data.startsWith('info:sold:')) {
        await answerCallbackQuery(queryId, 'Ikan ini sudah RESMI TERJUAL (SOLD OUT).', true);
        return NextResponse.json({ ok: true });
      }

      if (data.startsWith('info:booked:')) {
        const pId = data.replace('info:booked:', '');
        const p = await prisma.product.findUnique({ where: { id: pId } });
        const sisaMenit = p?.bookedUntil ? Math.max(0, Math.ceil((new Date(p.bookedUntil) - new Date()) / 60000)) : 0;
        const isMine = p?.bookedTelegramId && String(p.bookedTelegramId) === String(from.id);
        await answerCallbackQuery(
          queryId,
          isMine
            ? `Ikan ini sudah ada di keranjang Anda (sisa ~${sisaMenit} menit). Cek chat pribadi bot untuk Checkout Gabungan (1× ongkir)!`
            : `Ikan ini sedang di-booking oleh @${p?.bookedBy || 'pembeli'}. Sisa waktu pembayaran: ~${sisaMenit} menit.`,
          true
        );
        return NextResponse.json({ ok: true });
      }

      if (data.startsWith('info:expired:')) {
        await answerCallbackQuery(
          queryId,
          'Sesi Flash Drop untuk ikan ini sudah berakhir atau ditutup oleh admin.',
          true
        );
        return NextResponse.json({ ok: true });
      }

      // Refresh keranjang di DM bot
      if (data === 'cart:refresh') {
        const myProducts = await getActiveTelegramCart(prisma, from.id);
        const cartMsg = buildTelegramCartPayload(myProducts, buyerDisplay, from.id);
        try {
          await callTelegramApi('editMessageText', {
            chat_id: chatId,
            message_id: message?.message_id,
            text: cartMsg.text,
            parse_mode: 'Markdown',
            reply_markup: cartMsg.reply_markup,
          });
        } catch (editErr) {
          if (!String(editErr.message).includes('message is not modified')) {
            console.warn('Gagal refresh DM keranjang Telegram:', editErr.message);
          }
        }
        await answerCallbackQuery(queryId, 'Keranjang diperbarui.', false);
        return NextResponse.json({ ok: true });
      }

      // Lepas semua booking milik user ini dari DM bot
      if (data === 'cart:release_all') {
        const myProducts = await getActiveTelegramCart(prisma, from.id);
        if (myProducts.length > 0) {
          const ids = myProducts.map((p) => p.id);
          await prisma.product.updateMany({
            where: {
              id: { in: ids },
              bookedTelegramId: String(from.id),
              isSold: false,
            },
            data: {
              bookedBy: null,
              bookedTelegramId: null,
              bookedUntil: null,
            },
          });

          const recapTargets = new Map();
          for (const p of myProducts) {
            try {
              await updateTelegramDropMessage(
                { ...p, bookedBy: null, bookedTelegramId: null, bookedUntil: null },
                'OPEN'
              );
            } catch {
              // ignore
            }
            if (p.broadcastEventId) {
              recapTargets.set(p.broadcastEventId, p.telegramChatId);
            }
          }
          for (const [evId, evChatId] of recapTargets.entries()) {
            try {
              await broadcastLiveRecap(evId, evChatId);
            } catch {
              // ignore
            }
          }
        }

        const emptyCart = buildTelegramCartPayload([], buyerDisplay, from.id);
        try {
          await callTelegramApi('editMessageText', {
            chat_id: chatId,
            message_id: message?.message_id,
            text:
              `✅ *SEMUA BOOKING DIBATALKAN*\n━━━━━━━━━━━━━━━━━━━━\n` +
              `Seluruh ikan telah dilepas kembali agar tersedia di grup.\n\n` +
              emptyCart.text,
            parse_mode: 'Markdown',
            reply_markup: { inline_keyboard: [] },
          });
        } catch {
          // ignore
        }
        await answerCallbackQuery(queryId, 'Semua booking Anda berhasil dibatalkan.', false);
        return NextResponse.json({ ok: true });
      }

      // Kasus TAKE / AMBIL IKAN (Mode Keranjang Bot: kumpulkan banyak ikan -> 1x ongkir)
      if (data.startsWith('take:')) {
        const productId = data.replace('take:', '');

        // Eksekusi Atomic Transaction untuk mengunci ikan & memperpanjang sesi keranjang user
        const result = await prisma.$transaction(async (tx) => {
          const product = await tx.product.findUnique({
            where: { id: productId },
          });

          if (!product) {
            return { ok: false, error: 'Ikan tidak ditemukan di katalog.' };
          }

          if (product.isSold) {
            return { ok: false, error: 'Maaf, ikan ini sudah resmi TERJUAL (SOLD OUT)!' };
          }

          const now = new Date();
          const isDropExpired =
            !product.isDailyDrop ||
            (product.dropExpiresAt && new Date(product.dropExpiresAt) <= now);

          if (isDropExpired) {
            if (product.isDailyDrop) {
              await tx.product.update({
                where: { id: productId },
                data: {
                  isDailyDrop: false,
                  bookedBy: null,
                  bookedTelegramId: null,
                  bookedUntil: null,
                },
              });
            }
            return {
              ok: false,
              expired: true,
              product,
              error: 'Maaf, masa berlaku Flash Drop untuk ikan ini telah berakhir atau sesi sudah ditutup.',
            };
          }

          const isCurrentlyBooked = product.bookedUntil && new Date(product.bookedUntil) > now;

          if (isCurrentlyBooked) {
            if (String(product.bookedTelegramId) === String(from.id)) {
              const myProducts = await getActiveTelegramCart(tx, from.id, now);
              return { ok: true, alreadyBookedByMe: true, product, myProducts };
            }
            return {
              ok: false,
              error: `Maaf, ikan ini baru saja diamankan oleh @${product.bookedBy || 'orang lain'}! Tunggu 15 menit, jika tidak dibayar ikan akan kembali OPEN.`,
            };
          }

          // Kunci 15 menit (tetap tidak melebihi dropExpiresAt jika ada)
          const rawBookedUntil = new Date(now.getTime() + 15 * 60 * 1000);
          const cappedBookedUntil =
            product.dropExpiresAt && new Date(product.dropExpiresAt) < rawBookedUntil
              ? new Date(product.dropExpiresAt)
              : rawBookedUntil;

          const updated = await tx.product.update({
            where: { id: productId },
            data: {
              bookedBy: buyerDisplay,
              bookedTelegramId: String(from.id),
              bookedUntil: cappedBookedUntil,
              telegramMessageId: message?.message_id || product.telegramMessageId,
              telegramChatId: String(chatId || product.telegramChatId || ''),
            },
          });

          // Perpanjang waktu booking ikan lain yang sedang aktif di keranjang pembeli yang sama
          // agar ikan pertama tidak keburu hangus saat masih memilih ikan berikutnya di grup.
          const otherActive = await tx.product.findMany({
            where: {
              bookedTelegramId: String(from.id),
              isDailyDrop: true,
              isSold: false,
              bookedUntil: { gt: now },
              id: { not: productId },
            },
          });

          for (const other of otherActive) {
            const nextUntil =
              other.dropExpiresAt && new Date(other.dropExpiresAt) < rawBookedUntil
                ? new Date(other.dropExpiresAt)
                : rawBookedUntil;
            await tx.product.update({
              where: { id: other.id },
              data: { bookedUntil: nextUntil },
            });
          }

          const myProducts = await getActiveTelegramCart(tx, from.id, now);
          return { ok: true, updated, bookedUntil: cappedBookedUntil, myProducts };
        });

        if (!result.ok) {
          await answerCallbackQuery(queryId, result.error, true);

          if (result.expired && result.product?.telegramChatId && result.product?.telegramMessageId) {
            try {
              await callTelegramApi('editMessageReplyMarkup', {
                chat_id: result.product.telegramChatId,
                message_id: result.product.telegramMessageId,
                reply_markup: {
                  inline_keyboard: [
                    [{ text: '⏰ FLASH DEAL SELESAI', callback_data: `info:expired:${result.product.id}` }],
                  ],
                },
              });
            } catch {
              // ignore if message markup already updated or deleted
            }
          }

          return NextResponse.json({ ok: true });
        }

        // Sukses mengamankan ikan ke keranjang Telegram pembeli!
        const targetProduct = result.updated || result.product;
        const myProducts = result.myProducts?.length ? result.myProducts : [targetProduct];
        const cartMsg = buildTelegramCartPayload(myProducts, buyerDisplay, from.id);

        // 1. Update postingan grup menjadi BOOKED + perbarui Live Recap
        if (!result.alreadyBookedByMe) {
          await updateTelegramDropMessage(targetProduct, 'BOOKED', buyerDisplay);
          if (targetProduct.broadcastEventId) {
            try {
              await broadcastLiveRecap(targetProduct.broadcastEventId, targetProduct.telegramChatId || String(chatId));
            } catch (recapErr) {
              console.warn('Gagal broadcastLiveRecap dari webhook:', recapErr.message);
            }
          }
        }

        // 2. Kirim DM pribadi ke pembeli berisi daftar ikan & tombol Checkout Gabungan (1x ongkir)
        let dmSent = false;
        try {
          await callTelegramApi('sendMessage', {
            chat_id: from.id,
            text: cartMsg.text,
            parse_mode: 'Markdown',
            reply_markup: cartMsg.reply_markup,
          });
          dmSent = true;
        } catch (dmErr) {
          console.warn('Tidak dapat mengirim DM langsung ke user (mungkin belum /start bot):', dmErr.message);
        }

        if (dmSent) {
          await answerCallbackQuery(
            queryId,
            `✅ ${targetProduct.dropNumber || 'Ikan'} masuk keranjang (${myProducts.length} ikan). Cek chat pribadi bot untuk Checkout (1× ongkir)!`,
            false
          );
        } else {
          const botUsername = await getTelegramBotUsername();
          const startUrl = botUsername ? `https://t.me/${botUsername}?start=cart` : cartMsg.checkoutUrl;

          await answerCallbackQuery(
            queryId,
            botUsername
              ? `✅ ${targetProduct.dropNumber || 'Ikan'} diamankan (${myProducts.length} ikan di keranjang)! Tekan tombol "Buka Keranjang" lalu klik Start pada bot @${botUsername} untuk Checkout 1× ongkir.`
              : `✅ ${targetProduct.dropNumber || 'Ikan'} diamankan (${myProducts.length} ikan)!`,
            true
          );

          if (chatId && startUrl) {
            try {
              await callTelegramApi('sendMessage', {
                chat_id: chatId,
                reply_to_message_id: message?.message_id || undefined,
                text:
                  `🛒 *@${String(buyerDisplay).replace(/^@/, '')}* mengamankan *${targetProduct.dropNumber || targetProduct.name}* (${myProducts.length} ikan di keranjang).\n` +
                  `Klik tombol di bawah untuk membuka keranjang & checkout 1× ongkir:`,
                parse_mode: 'Markdown',
                reply_markup: {
                  inline_keyboard: [
                    [
                      {
                        text: `🛒 Buka Keranjang (${myProducts.length} Ikan)`,
                        url: startUrl,
                      },
                    ],
                  ],
                },
              });
            } catch {
              // ignore fallback reply error
            }
          }
        }

        return NextResponse.json({ ok: true, checkoutUrl: cartMsg.checkoutUrl });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Telegram webhook error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

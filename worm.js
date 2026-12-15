import OBR from "https://jsdelivr.net";

const META_KEY = "obr-worm-boss/chain";

// Заметные SVG-иконки
const LINK_ICON = "data:image/svg+xml,%3Csvg xmlns='http://w3.org' viewBox='0 0 24 24' fill='%23ff9800'%3E%3Cpath d='M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z'/%3E%3C/svg%3E";
const UNLINK_ICON = "data:image/svg+xml,%3Csvg xmlns='http://w3.org' viewBox='0 0 24 24' fill='%23f44336'%3E%3Cpath d='M17 7h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1 0 1.43-.98 2.63-2.31 2.98l1.46 1.46C20.88 15.61 22 13.95 22 12c0-2.76-2.24-5-5-5zm-1 4h-2.19l2 2H16v-2zM2 4.27l3.11 3.11C3.29 8.12 2 9.91 2 12c0 2.76 2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1 0-1.59 1.21-2.9 2.76-3.07L8.73 11H8v2h2.73L13 15.27V17h1.73l4.01 4L20 19.74 3.27 3 2 4.27z'/%3E%3C/svg%3E";

let lastPositions = new Map();
let isUpdating = false;

OBR.onReady(async () => {
  // 1. Всплывающее сообщение при запуске
  OBR.notification.show("🐛 Worm Boss загружен! Ищите оранжевую иконку сверху.", "SUCCESS");

  // 2. Кнопка "Связать в червя" (появляется при выделении 2+ объектов)
  OBR.contextMenu.create({
    id: "worm-boss-link",
    icons: [
      {
        icon: LINK_ICON,
        label: "🔗 Сделать червя (Связать)",
        filter: {
          min: 2,
          every: [{ key: "type", value: "IMAGE" }]
        }
      }
    ],
    async onClick(context) {
      const items = context.items;
      // Сортируем слева направо, чтобы голова была понятной
      const sorted = [...items].sort((a, b) => a.position.x - b.position.x);
      const ids = sorted.map((i) => i.id);

      await OBR.scene.items.updateItems(ids, (draft) => {
        for (let i = 0; i < draft.length; i++) {
          draft[i].metadata[META_KEY] = {
            headId: ids[0],
            followId: i === 0 ? null : ids[i - 1],
            index: i
          };
        }
      });

      OBR.notification.show(`🐛 Червь создан из ${ids.length} сегментов! Двигайте крайний левый токен.`, "INFO");
    }
  });

  // 3. Кнопка "Разъединить червя"
  OBR.contextMenu.create({
    id: "worm-boss-unlink",
    icons: [
      {
        icon: UNLINK_ICON,
        label: "❌ Разъединить червя",
        filter: {
          min: 1,
          some: [{ key: ["metadata", META_KEY], value: undefined, operator: "!=" }]
        }
      }
    ],
    async onClick(context) {
      const ids = context.items.map((i) => i.id);
      await OBR.scene.items.updateItems(ids, (draft) => {
        for (const item of draft) {
          delete item.metadata[META_KEY];
        }
      });
      OBR.notification.show("Сегменты червя отвязаны.", "WARNING");
    }
  });

  // Запоминаем начальные позиции
  const initialItems = await OBR.scene.items.getItems();
  initialItems.forEach((item) => lastPositions.set(item.id, { ...item.position }));

  // 4. Логика движения сегментов друг за другом
  OBR.scene.items.onChange(async (items) => {
    if (isUpdating) return;

    const wormParts = items.filter((item) => item.metadata && item.metadata[META_KEY]);
    if (wormParts.length === 0) {
      items.forEach((item) => lastPositions.set(item.id, { ...item.position }));
      return;
    }

    // Сортируем по порядку от головы (index 0) к хвосту
    wormParts.sort((a, b) => a.metadata[META_KEY].index - b.metadata[META_KEY].index);

    const updates = new Map();
    const currentPos = new Map(items.map((i) => [i.id, { ...i.position }]));

    for (const part of wormParts) {
      const meta = part.metadata[META_KEY];
      if (!meta.followId) continue; // Это голова, её двигает игрок

      const leaderPos = updates.get(meta.followId) || currentPos.get(meta.followId);
      const leaderPrevPos = lastPositions.get(meta.followId);
      const myPos = currentPos.get(part.id);

      if (!leaderPos || !leaderPrevPos || !myPos) continue;

      // Проверяем, сдвинулся ли ведущий сегмент
      const movedDist = Math.hypot(leaderPos.x - leaderPrevPos.x, leaderPos.y - leaderPrevPos.y);
      if (movedDist > 2) {
        // Встаём на прошлое место ведущего сегмента (или тянемся за ним)
        const angle = Math.atan2(myPos.y - leaderPos.y, myPos.x - leaderPos.x);
        const spacing = Math.hypot(myPos.x - leaderPrevPos.x, myPos.y - leaderPrevPos.y);
        const dist = Math.max(spacing, 70); // минимальная дистанция между сегментами

        updates.set(part.id, {
          x: leaderPos.x + Math.cos(angle) * dist,
          y: leaderPos.y + Math.sin(angle) * dist
        });
      }
    }

    if (updates.size > 0) {
      isUpdating = true;
      try {
        await OBR.scene.items.updateItems([...updates.keys()], (draft) => {
          for (const item of draft) {
            const next = updates.get(item.id);
            if (next) {
              item.position.x = next.x;
              item.position.y = next.y;
            }
          }
        });
      } finally {
        isUpdating = false;
      }
    }

    items.forEach((item) => {
      const finalPos = updates.get(item.id) || item.position;
      lastPositions.set(item.id, { ...finalPos });
    });
  });
});

import OBR from "https://unpkg.com";

const META_KEY = "worm-boss-extension/data";
const SEGMENT_SPACING = 110;

// Встроенные SVG-иконки (не зависят от внешних сайтов)
const ICON_LINK =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://w3.org" viewBox="0 0 24 24" fill="white"><path d="M17 7h-4v2h4c1.65 0 3 1.35 3 3s-1.35 3-3 3h-4v2h4c2.76 0 5-2.24 5-5s-2.24-5-5-5zm-6 8H7c-1.65 0-3-1.35-3-3s1.35-3 3-3h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-2zm-3-4h8v2H8v-2z"/></svg>'
  );

const ICON_UNLINK =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://w3.org" viewBox="0 0 24 24" fill="white"><path d="M17 7h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1 0 1.43-.98 2.63-2.31 2.98l1.46 1.46C20.88 15.61 22 13.95 22 12c0-2.76-2.24-5-5-5zm-1 4h-2.19l2 2H16v-2zM2 4.27l3.11 3.11C3.29 8.12 2 9.91 2 12c0 2.76 2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1 0-1.59 1.21-2.9 2.76-3.07L8.73 11H8v2h2.73L13 15.27V17h1.73l4.01 4L20 19.74 3.27 3 2 4.27z"/></svg>'
  );

let isUpdating = false;

OBR.onReady(() => {
  setupContextMenu();
  trackWormMovement();
});

function setupContextMenu() {
  // Кнопка появляется при выделении 2 и более токенов (на любом слое)
  OBR.contextMenu.create({
    id: "worm-boss/link",
    icons: [
      {
        icon: ICON_LINK,
        label: "Связать в червя (1-й = Голова)",
        filter: {
          min: 2,
        },
      },
    ],
    async onClick(context) {
      const items = context.items;
      const wormId = crypto.randomUUID();

      await OBR.scene.items.updateItems(items, (draft) => {
        draft.forEach((item, index) => {
          item.metadata[META_KEY] = {
            wormId: wormId,
            order: index,
          };
          item.zIndex = 1000 - index;
        });
      });

      OBR.notification.show(`Червь создан! Сегментов: ${items.length}`);
    },
  });

  // Кнопка отвязки появляется, если хотя бы один выделенный токен входит в червя
  OBR.contextMenu.create({
    id: "worm-boss/unlink",
    icons: [
      {
        icon: ICON_UNLINK,
        label: "Отвязать от червя",
        filter: {
          some: [{ key: ["metadata", META_KEY], operator: "!=", value: undefined }],
        },
      },
    ],
    async onClick(context) {
      await OBR.scene.items.updateItems(context.items, (draft) => {
        for (const item of draft) {
          delete item.metadata[META_KEY];
        }
      });
      OBR.notification.show("Связь сегментов удалена");
    },
  });
}

function trackWormMovement() {
  OBR.scene.items.onChange(async (items) => {
    if (isUpdating) return;

    const worms = {};
    for (const item of items) {
      const data = item.metadata[META_KEY];
      if (data && data.wormId) {
        if (!worms[data.wormId]) worms[data.wormId] = [];
        worms[data.wormId].push(item);
      }
    }

    const updates = [];

    for (const wormId in worms) {
      const chain = worms[wormId].sort(
        (a, b) => a.metadata[META_KEY].order - b.metadata[META_KEY].order
      );

      if (chain.length < 2) continue;

      for (let i = 1; i < chain.length; i++) {
        const leader = chain[i - 1];
        const follower = chain[i];

        const dx = leader.position.x - follower.position.x;
        const dy = leader.position.y - follower.position.y;
        const distance = Math.hypot(dx, dy);

        if (Math.abs(distance - SEGMENT_SPACING) > 2) {
          const angle = Math.atan2(dy, dx);

          const newX = leader.position.x - Math.cos(angle) * SEGMENT_SPACING;
          const newY = leader.position.y - Math.sin(angle) * SEGMENT_SPACING;
          const newRotation = (angle * 180) / Math.PI + 90;

          follower.position = { x: newX, y: newY };
          follower.rotation = newRotation;

          updates.push({
            id: follower.id,
            position: { x: newX, y: newY },
            rotation: newRotation,
          });
        }
      }
    }

    if (updates.length > 0) {
      isUpdating = true;
      try {
        await OBR.scene.items.updateItems(
          updates.map((u) => u.id),
          (draft) => {
            for (const item of draft) {
              const target = updates.find((u) => u.id === item.id);
              if (target) {
                item.position = target.position;
                item.rotation = target.rotation;
              }
            }
          }
        );
      } finally {
        isUpdating = false;
      }
    }
  });
}

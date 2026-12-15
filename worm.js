import OBR from "https://esm.sh";

const META_KEY = "worm-boss-extension/data";
const SEGMENT_SPACING = 110;

let isUpdating = false;

OBR.onReady(() => {
  setupContextMenu();
  trackWormMovement();
});

function setupContextMenu() {
  OBR.contextMenu.create({
    id: "worm-boss/link",
    icons: [
      {
        icon: "https://iconify.design",
        label: "Связать в червя (1-й = Голова)",
        filter: {
          every: [{ key: "layer", value: "CHARACTER" }],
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

  OBR.contextMenu.create({
    id: "worm-boss/unlink",
    icons: [
      {
        icon: "https://iconify.design",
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

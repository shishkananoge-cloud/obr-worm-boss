import OBR from "https://esm.sh";

const META_KEY = "obr-worm-boss/chain";
const ICON_PATH = "/obr-worm-boss/icon.svg";

let lastPositions = new Map();
let isUpdating = false;

// Функция создания червя из выделенных токенов
async function linkSelectedTokens() {
  const selection = await OBR.player.getSelection();
  if (!selection || selection.length < 2) {
    OBR.notification.show("🐛 Сначала выделите рамкой 2 или больше токенов!", "WARNING");
    return;
  }

  const items = await OBR.scene.items.getItems(selection);
  const sorted = [...items].sort((a, b) => a.position.x - b.position.x);
  const ids = sorted.map((i) => i.id);

  await OBR.scene.items.updateItems(ids, (draft) => {
    for (let i = 0; i < draft.length; i++) {
      // Отключаем стандартную жёсткую привязку Owlbear Rodeo
      draft[i].attachedTo = undefined;
      draft[i].metadata[META_KEY] = {
        headId: ids[0],
        followId: i === 0 ? null : ids[i - 1],
        index: i
      };
    }
  });

  OBR.notification.show(`🐛 Червь из ${ids.length} сегментов создан! Двигайте крайний левый токен.`, "SUCCESS");
}

// Функция разъединения
async function unlinkAllWorms() {
  const items = await OBR.scene.items.getItems(
    (item) => Boolean(item.metadata && item.metadata[META_KEY])
  );
  if (items.length === 0) return;

  await OBR.scene.items.updateItems(items.map((i) => i.id), (draft) => {
    for (const item of draft) {
      delete item.metadata[META_KEY];
    }
  });
  OBR.notification.show("🐛 Все сегменты червя отвязаны.", "INFO");
}

OBR.onReady(async () => {
  OBR.notification.show("🐛 Worm Boss активен!", "SUCCESS");

  // Кнопка прямо на панели выделенного токена (появляется при выделении 2+ токенов)
  OBR.contextMenu.create({
    id: "worm-boss-link",
    icons: [
      {
        icon: ICON_PATH,
        label: "🐛 Сделать червя",
        filter: {
          min: 2
        }
      }
    ],
    onClick() {
      linkSelectedTokens();
    }
  });

  // Кнопка отвязки на панели токена
  OBR.contextMenu.create({
    id: "worm-boss-unlink",
    icons: [
      {
        icon: ICON_PATH,
        label: "❌ Разъединить червя",
        filter: {
          min: 1,
          some: [{ key: ["metadata", META_KEY], value: undefined, operator: "!=" }]
        }
      }
    ],
    onClick() {
      unlinkAllWorms();
    }
  });

  // Слушаем нажатие кнопок из всплывающего окна popover.html
  OBR.broadcast.onMessage("obr-worm-boss/cmd", (event) => {
    if (event.data === "LINK") linkSelectedTokens();
    if (event.data === "UNLINK") unlinkAllWorms();
  });

  const initialItems = await OBR.scene.items.getItems();
  initialItems.forEach((item) => lastPositions.set(item.id, { ...item.position }));

  // Плавный просчёт изгиба сегментов за головой
  OBR.scene.items.onChange(async (items) => {
    if (isUpdating) return;

    const wormParts = items.filter((item) => item.metadata && item.metadata[META_KEY]);
    if (wormParts.length === 0) {
      items.forEach((item) => lastPositions.set(item.id, { ...item.position }));
      return;
    }

    wormParts.sort((a, b) => a.metadata[META_KEY].index - b.metadata[META_KEY].index);

    const updates = new Map();
    const currentPos = new Map(items.map((i) => [i.id, { ...i.position }]));

    for (const part of wormParts) {
      const meta = part.metadata[META_KEY];
      if (!meta.followId) continue;

      const leaderPos = updates.get(meta.followId) || currentPos.get(meta.followId);
      const leaderPrevPos = lastPositions.get(meta.followId);
      const myPos = currentPos.get(part.id);

      if (!leaderPos || !leaderPrevPos || !myPos) continue;

      const movedDist = Math.hypot(leaderPos.x - leaderPrevPos.x, leaderPos.y - leaderPrevPos.y);
      if (movedDist > 2) {
        const dx = myPos.x - leaderPos.x;
        const dy = myPos.y - leaderPos.y;
        const angle = Math.atan2(dy, dx);
        const spacing = Math.max(Math.hypot(myPos.x - leaderPrevPos.x, myPos.y - leaderPrevPos.y), 75);

        updates.set(part.id, {
          x: leaderPos.x + Math.cos(angle) * spacing,
          y: leaderPos.y + Math.sin(angle) * spacing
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

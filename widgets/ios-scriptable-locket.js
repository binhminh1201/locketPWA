// Locket Gold Widget for iOS Scriptable (https://scriptable.app)
// Lấy API_URL & APP_URL trực tiếp trong tab "Widget" của PWA sau khi đăng nhập.

const API_URL = "https://YOUR_DOMAIN_OR_IP/api/widget/latest?token=YOUR_WIDGET_TOKEN";
const APP_URL = "https://YOUR_DOMAIN_OR_IP";

const w = new ListWidget();
w.url = APP_URL;
w.setPadding(12, 12, 12, 12);
w.backgroundColor = new Color("#0A0A0C");
w.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000); // gợi ý iOS refresh mỗi ~5 phút

try {
  const data = await new Request(API_URL).loadJSON();
  if (!data.empty && data.imageUrl) {
    const img = await new Request(data.imageUrl).loadImage();
    w.backgroundImage = img;
    w.addSpacer();

    const pill = w.addStack();
    pill.backgroundColor = new Color("#000000", 0.62);
    pill.cornerRadius = 12;
    pill.setPadding(5, 9, 5, 9);

    const label = data.caption
      ? `${data.authorName}: ${data.caption}`
      : `${data.authorAvatar || "✨"} ${data.authorName}`;
    const txt = pill.addText(label);
    txt.font = Font.boldSystemFont(12);
    txt.textColor = Color.white();
    txt.lineLimit = 1;
  } else {
    const t = w.addText("Locket Gold\nChưa có ảnh mới");
    t.textColor = new Color("#FFE066");
    t.font = Font.boldSystemFont(14);
    t.centerAlignText();
  }
} catch (err) {
  const t = w.addText("Không tải được Widget");
  t.textColor = Color.red();
  t.font = Font.systemFont(12);
}

if (config.runsInWidget) {
  Script.setWidget(w);
} else {
  await w.presentSmall();
}
Script.complete();

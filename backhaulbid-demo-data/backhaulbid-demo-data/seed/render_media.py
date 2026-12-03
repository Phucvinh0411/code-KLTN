"""Renders every file listed in media-requests.json into media/<slot>.<ext>.

Scene photos start from real Unsplash photos (cached in media/_base) with a camera-style stamp
(time, GPS, plate). Documents are clean text pages marked as sample data. Existing files are kept.
"""
import hashlib
import json
import os
import sys
import urllib.request

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "media")
BASE = os.path.join(OUT, "_base")
os.makedirs(BASE, exist_ok=True)

FONT_DIR = os.path.join(os.environ.get("WINDIR", "C:/Windows"), "Fonts")


def font(size, bold=False):
    name = "arialbd.ttf" if bold else "arial.ttf"
    return ImageFont.truetype(os.path.join(FONT_DIR, name), size)


def seed(text):
    return int(hashlib.sha256(text.encode("utf-8")).hexdigest()[:8], 16)


SCENE_PHOTOS = {
    "loading": ["photo-1553413077-190dd305871c", "photo-1586528116311-ad8dd3c8310d", "photo-1616401784845-180882ba9ba8"],
    "delivery": ["photo-1566576721346-d4a3b4eaeb55", "photo-1580674285054-bed31e145f59"],
    "damage": ["photo-1580674285054-bed31e145f59", "photo-1566576721346-d4a3b4eaeb55"],
    "packaging": ["photo-1566576721346-d4a3b4eaeb55"],
    "truck": ["photo-1601584115197-04ecc0da31d7", "photo-1519003722824-194d4455a60c"],
    "traffic": ["photo-1519003722824-194d4455a60c"],
    "breakdown": ["photo-1504222490345-c075b6008014"],
    "scale": ["photo-1601584115197-04ecc0da31d7"],
}


def base_photo(photo_id):
    path = os.path.join(BASE, photo_id + ".jpg")
    if not os.path.exists(path):
        url = f"https://images.unsplash.com/{photo_id}?w=1600&q=80&fm=jpg"
        with urllib.request.urlopen(url, timeout=60) as response, open(path, "wb") as fh:
            fh.write(response.read())
    return Image.open(path).convert("RGB")


def photo(spec, slot):
    s = seed(slot)
    options = SCENE_PHOTOS[spec.get("scene", "truck")]
    img = base_photo(options[s % len(options)])
    w, h = img.size
    # A different crop/zoom per slot so no two uploads look identical.
    zoom = 0.72 + (s % 20) / 100
    cw, ch = int(w * zoom), int(h * zoom)
    x0 = (s // 7) % max(1, w - cw)
    y0 = (s // 13) % max(1, h - ch)
    img = img.crop((x0, y0, x0 + cw, y0 + ch)).resize((1280, int(1280 * ch / cw)))
    if s % 3 == 0:
        img = ImageOps.mirror(img)
    if spec.get("damaged"):
        img = img.filter(ImageFilter.GaussianBlur(0.6))
    d = ImageDraw.Draw(img, "RGBA")
    W, H = img.size
    if spec.get("damaged"):
        cx, cy, r = W // 2 + (s % 200) - 100, H // 2 + (s % 120) - 60, 120 + s % 60
        d.ellipse((cx - r, cy - r, cx + r, cy + r), outline=(230, 40, 40, 255), width=7)
        d.text((cx - r, cy - r - 46), "Vị trí hư hỏng", font=font(34, True), fill=(230, 40, 40, 255))
    bar = 112
    d.rectangle((0, H - bar, W, H), fill=(0, 0, 0, 150))
    d.text((24, H - bar + 12), spec.get("caption", "")[:70], font=font(30, True), fill=(255, 255, 255, 255))
    d.text((24, H - bar + 58), f"{spec.get('at', '')}  •  GPS {spec.get('gps', '')}  •  Xe {spec.get('plate', '')}",
           font=font(24), fill=(255, 220, 120, 255))
    d.text((W - 270, 20), "BackHaulBid Camera", font=font(24, True), fill=(255, 255, 255, 220))
    return img


def wrap(text, fnt, width, draw):
    words, lines, cur = text.split(), [], ""
    for word in words:
        test = (cur + " " + word).strip()
        if draw.textlength(test, font=fnt) <= width:
            cur = test
        else:
            lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def document(spec, slot):
    W, H = 1240, 1754
    img = Image.new("RGB", (W, H), (255, 255, 255))
    d = ImageDraw.Draw(img)
    d.rectangle((40, 40, W - 40, H - 40), outline=(40, 70, 140), width=3)
    d.text((W // 2, 120), "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", font=font(34, True), fill=(20, 20, 20), anchor="mm")
    d.text((W // 2, 168), "Độc lập – Tự do – Hạnh phúc", font=font(30, True), fill=(20, 20, 20), anchor="mm")
    d.line((W // 2 - 170, 196, W // 2 + 170, 196), fill=(20, 20, 20), width=2)
    y = 290
    for line in wrap(spec.get("title", ""), font(44, True), W - 220, d):
        d.text((W // 2, y), line, font=font(44, True), fill=(160, 20, 20), anchor="mm")
        y += 62
    if spec.get("subtitle"):
        d.text((W // 2, y + 6), spec["subtitle"], font=font(30), fill=(60, 60, 60), anchor="mm")
        y += 50
    y += 70
    for label, value in spec.get("fields", []):
        d.text((130, y), f"{label}:", font=font(30, True), fill=(30, 30, 30))
        lines = wrap(str(value), font(30), W - 560, d)
        for i, line in enumerate(lines):
            d.text((520, y + i * 44), line, font=font(30), fill=(30, 30, 30))
        y += max(1, len(lines)) * 44 + 28
    s = seed(slot)
    # stamp and signature area
    cx, cy = W - 330, min(H - 330, y + 230)
    d.ellipse((cx - 120, cy - 120, cx + 120, cy + 120), outline=(200, 30, 30), width=6)
    d.ellipse((cx - 98, cy - 98, cx + 98, cy + 98), outline=(200, 30, 30), width=2)
    d.text((cx, cy), "ĐÃ KÝ", font=font(34, True), fill=(200, 30, 30), anchor="mm")
    d.text((cx, cy - 165), "ĐẠI DIỆN CƠ QUAN / ĐƠN VỊ", font=font(26, True), fill=(30, 30, 30), anchor="mm")
    d.line((cx - 140, cy + 160, cx + 140, cy + 160), fill=(30, 30, 140), width=3)
    d.text((130, H - 120), f"Bản lưu điện tử hồ sơ BackHaulBid – dữ liệu mẫu • Mã tham chiếu {s:08X}",
           font=font(22), fill=(130, 130, 130))
    return img


def license_card(spec, slot):
    W, H = 1100, 690
    img = Image.new("RGB", (W, H), (246, 236, 214))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((10, 10, W - 10, H - 10), radius=30, outline=(150, 110, 60), width=4)
    d.text((W // 2, 60), "GIẤY PHÉP LÁI XE / DRIVER'S LICENSE", font=font(38, True), fill=(170, 30, 30), anchor="mm")
    d.rectangle((50, 130, 330, 480), fill=(205, 205, 205), outline=(120, 120, 120), width=2)
    d.ellipse((130, 170, 250, 290), fill=(150, 150, 150))
    d.rounded_rectangle((95, 300, 285, 470), radius=60, fill=(150, 150, 150))
    rows = [("Số / No", spec["number"]), ("Họ tên / Full name", spec["name"].upper()), ("Hạng / Class", spec["cls"]),
            ("Có giá trị đến / Expires", "02/10/2026" if spec.get("expired") else "15/08/2031")]
    y = 140
    for label, value in rows:
        d.text((370, y), label, font=font(24), fill=(90, 70, 50))
        d.text((370, y + 32), value, font=font(34, True), fill=(20, 20, 20))
        y += 92
    d.text((50, H - 70), "Bản chụp hồ sơ tài xế – dữ liệu mẫu", font=font(22), fill=(120, 100, 80))
    return img


def avatar(spec, slot):
    palette = [(31, 111, 235), (16, 150, 110), (200, 90, 30), (130, 70, 200), (190, 40, 90), (20, 130, 160)]
    color = palette[seed(slot) % len(palette)]
    img = Image.new("RGB", (512, 512), color)
    d = ImageDraw.Draw(img)
    parts = spec["name"].split()
    initials = (parts[-2][0] + parts[-1][0]) if len(parts) > 1 else parts[0][:2]
    d.text((256, 256), initials.upper(), font=font(190, True), fill=(255, 255, 255), anchor="mm")
    return img


def id_front(spec, slot):
    W, H = 1012, 638
    img = Image.new("RGB", (W, H), (226, 236, 246))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((6, 6, W - 6, H - 6), radius=28, outline=(70, 110, 160), width=4)
    d.text((W // 2, 48), "CĂN CƯỚC CÔNG DÂN – BẢN CHỤP MẪU", font=font(34, True), fill=(160, 30, 30), anchor="mm")
    d.rectangle((40, 110, 290, 440), fill=(200, 205, 212))
    d.ellipse((105, 150, 225, 270), fill=(140, 145, 150))
    d.rounded_rectangle((75, 280, 255, 430), radius=60, fill=(140, 145, 150))
    rows = [("Số định danh", spec["citizen"]), ("Họ và tên", spec["name"].upper()), ("Ngày sinh", "/".join(reversed(spec["dob"].split("-")))),
            ("Giới tính", "Nữ" if spec.get("sex") == "F" else "Nam"), ("Quốc tịch", "Việt Nam")]
    y = 110
    for label, value in rows:
        d.text((320, y), label, font=font(22), fill=(70, 70, 90))
        d.text((320, y + 28), value, font=font(30, True), fill=(20, 20, 30))
        y += 82
    return img


def id_back(spec, slot):
    W, H = 1012, 638
    img = Image.new("RGB", (W, H), (232, 238, 244))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((6, 6, W - 6, H - 6), radius=28, outline=(70, 110, 160), width=4)
    d.rectangle((60, 70, 260, 270), outline=(120, 120, 130), width=3)
    d.text((160, 170), "CHIP", font=font(40, True), fill=(150, 140, 90), anchor="mm")
    d.text((320, 90), "Đặc điểm nhận dạng: Nốt ruồi cách 2cm dưới mép trái", font=font(24), fill=(40, 40, 60))
    d.text((320, 140), "Bản chụp mặt sau – dữ liệu mẫu", font=font(24), fill=(110, 110, 130))
    mrz = f"IDVNM{spec['citizen'][3:]}<<<<<<<<<<<<<<<<"[:30]
    for i, line in enumerate([mrz, "8501019M3001014VNM<<<<<<<<<<<6", "MAU<<DU<LIEU<<<<<<<<<<<<<<<<<<"]):
        d.text((60, 430 + i * 56), line, font=font(38, True), fill=(30, 30, 40))
    return img


def selfie(spec, slot):
    img = Image.new("RGB", (720, 960), (214, 222, 230))
    d = ImageDraw.Draw(img)
    d.ellipse((230, 200, 490, 500), fill=(196, 160, 132))
    d.rounded_rectangle((150, 520, 570, 960), radius=140, fill=(60, 80, 120))
    d.ellipse((150, 120, 570, 640), outline=(40, 180, 90), width=6)
    d.text((360, 60), "Ảnh chân dung xác thực – mẫu", font=font(30, True), fill=(40, 60, 80), anchor="mm")
    return img


RENDER = {"photo": photo, "doc": document, "license": license_card, "avatar": avatar,
          "idcard_front": id_front, "idcard_back": id_back, "selfie": selfie}


def main():
    with open(os.path.join(HERE, "media-requests.json"), encoding="utf-8") as fh:
        requests = json.load(fh)
    made = 0
    for req in requests:
        path = os.path.join(OUT, f"{req['slot']}.{req['ext']}")
        if os.path.exists(path):
            continue
        img = RENDER[req["spec"]["type"]](req["spec"], req["slot"])
        if req["ext"] == "pdf":
            img.convert("RGB").save(path, "PDF", resolution=150)
        elif req["ext"] == "jpg":
            img.convert("RGB").save(path, "JPEG", quality=82)
        else:
            if req["spec"]["type"] == "photo":
                img = img.convert("RGB").quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
            img.save(path, "PNG", optimize=True)
        made += 1
    print(f"rendered {made} new file(s); {len(requests)} total")


if __name__ == "__main__":
    sys.exit(main())

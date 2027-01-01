from pathlib import Path
import math

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
ASSETS = ROOT / "assets"
GREEN = "#2FAE43"
LIGHT_GREEN = "#EAF8EE"
DARK_TEXT = "#111827"
SCALE = 3
RESAMPLE = getattr(Image, "Resampling", Image).LANCZOS


def draw_cloche(draw, size, color, center=None, span=None):
    center = center or (size / 2, size / 2)
    span = span or size * 0.62
    cx, cy = center
    radius_x = span * 0.34
    radius_y = span * 0.27
    base_y = cy + span * 0.12
    stroke = max(2, round(span * 0.045))
    points = []
    for step in range(49):
        angle = math.pi - step * math.pi / 48
        points.append(
            (
                round(cx + radius_x * math.cos(angle)),
                round(base_y - radius_y * math.sin(angle)),
            )
        )
    draw.line(points, fill=color, width=stroke, joint="curve")
    draw.line(
        (round(cx - radius_x - stroke * 0.5), round(base_y),
         round(cx + radius_x + stroke * 0.5), round(base_y)),
        fill=color,
        width=stroke,
    )
    lower_y = round(base_y + span * 0.095)
    draw.line(
        (round(cx - radius_x * 0.72), lower_y, round(cx + radius_x * 0.72), lower_y),
        fill=color,
        width=stroke,
    )
    knob_radius = stroke * 0.62
    knob_y = round(base_y - radius_y - span * 0.035)
    draw.ellipse(
        (
            round(cx - knob_radius),
            round(knob_y - knob_radius),
            round(cx + knob_radius),
            round(knob_y + knob_radius),
        ),
        fill=color,
    )


def render(size, background, circle=False, mark_color=DARK_TEXT, span_ratio=0.62):
    image = Image.new("RGBA", (size * SCALE, size * SCALE), background)
    draw = ImageDraw.Draw(image)
    scaled_size = size * SCALE
    if circle:
        inset = round(scaled_size * 0.13)
        draw.ellipse((inset, inset, scaled_size - inset, scaled_size - inset), fill=LIGHT_GREEN)
    draw_cloche(
        draw,
        scaled_size,
        mark_color,
        center=(scaled_size / 2, scaled_size / 2),
        span=scaled_size * span_ratio,
    )
    return image.resize((size, size), RESAMPLE)


def save_icon(size, path, background=GREEN, circle=True, span_ratio=0.58):
    render(size, background, circle=circle, span_ratio=span_ratio).save(path)


def generate():
    PUBLIC.mkdir(exist_ok=True)
    ASSETS.mkdir(exist_ok=True)

    save_icon(1024, ASSETS / "icon-only.png", span_ratio=0.59)
    save_icon(1024, ASSETS / "icon-background.png", circle=False)

    foreground = Image.new("RGBA", (1024 * SCALE, 1024 * SCALE), (0, 0, 0, 0))
    draw_cloche(
        ImageDraw.Draw(foreground),
        1024 * SCALE,
        DARK_TEXT,
        center=(512 * SCALE, 512 * SCALE),
        span=1024 * SCALE * 0.60,
    )
    foreground.resize((1024, 1024), RESAMPLE).save(
        ASSETS / "icon-foreground.png"
    )

    splash_size = 2732
    splash = Image.new("RGBA", (splash_size, splash_size), LIGHT_GREEN)
    draw = ImageDraw.Draw(splash)
    circle_radius = round(splash_size * 0.19)
    draw.ellipse(
        (
            splash_size // 2 - circle_radius,
            splash_size // 2 - circle_radius,
            splash_size // 2 + circle_radius,
            splash_size // 2 + circle_radius,
        ),
        fill=GREEN,
    )
    draw_cloche(
        draw,
        splash_size,
        LIGHT_GREEN,
        center=(splash_size / 2, splash_size / 2),
        span=splash_size * 0.44,
    )
    splash.save(ASSETS / "splash.png")

    for size, name in ((192, "pwa-192.png"), (512, "pwa-512.png")):
        save_icon(size, PUBLIC / name, circle=True, span_ratio=0.55)
    save_icon(512, PUBLIC / "pwa-maskable-512.png", circle=False, span_ratio=0.48)
    save_icon(180, PUBLIC / "apple-touch-icon.png", circle=True, span_ratio=0.55)

    favicon = render(48, GREEN, circle=True, span_ratio=0.52).convert("RGB")
    favicon.save(PUBLIC / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32), (48, 48)])


if __name__ == "__main__":
    generate()

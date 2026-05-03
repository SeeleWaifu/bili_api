import json
import requests
from io import BytesIO
from PIL import Image, ImageDraw, ImageFont
import platform

def load_image(url):
    resp = requests.get(f"https://static.geetest.com/{url}", timeout=10)
    resp.raise_for_status()
    return Image.open(BytesIO(resp.content)).convert('RGB')

def mark_positions(data):
    match platform.system():
        case "Windows":
            font = ImageFont.truetype("arial.ttf", 16)
        case "Darwin":
            font = ImageFont.truetype("/System/Library/Fonts/Helvetica.ttc", 16)
        case "Linux":
            font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 16)
        case _:
            font = ImageFont.load_default()

    img = load_image(data['pic'])
    w, h = img.size
    print(f"Original image size: {w}x{h}")

    draw = ImageDraw.Draw(img)
    r = 8  # radius of the circle to draw around each position

    i = 0
    for x_norm, y_norm in data['positions']:
        x_pixel = x_norm * 344
        y_pixel = y_norm * 344
        draw.ellipse(
            [x_pixel - r, y_pixel - r, x_pixel + r, y_pixel + r],
            fill='red', outline='white', width=2
        )
        text_x = x_pixel + r + 4
        text_y = y_pixel - r - 4

        draw.text((text_x - 1, text_y - 1), f"{i}", fill='black', font=font)
        draw.text((text_x + 1, text_y - 1), f"{i}", fill='black', font=font)
        draw.text((text_x - 1, text_y + 1), f"{i}", fill='black', font=font)
        draw.text((text_x + 1, text_y + 1), f"{i}", fill='black', font=font)

        draw.text((text_x, text_y), f"{i}", fill='white', font=font)
        i += 1

    img.show() 
    return img

if __name__ == '__main__':
    input_data = {
        "pic":"captcha_v3/batch/v3/140447/2026-05-02T16/word/6df59d9375444d64b1d3e455b139c2f6.jpg'","positions":[                
    [ 0.2688953488372093, 0.5465116279069767 ],
    [ 0.20203488372093023, 0.8299418604651163 ],
    [ 0.5813953488372093, 0.45348837209302323 ],
    [ 0.41424418604651164, 0.1875 ]]
        }
    mark_positions(input_data)
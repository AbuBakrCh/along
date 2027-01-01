import {
  Gravity,
  ImageMagick,
  initializeImageMagick,
  MagickFormat,
  MagickGeometry,
  MagickReadSettings,
  ResourceLimits,
  type IMagickImage,
} from '@imagemagick/magick-wasm';

await initializeImageMagick(
  await Deno.readFile(
    new URL('magick.wasm', import.meta.resolve('@imagemagick/magick-wasm/magick.wasm')),
  ),
);

// The app sends less. A hosted function gets about 2 seconds of processor time,
// which a much bigger picture would use up.
ResourceLimits.width = 1600n;
ResourceLimits.height = 1600n;

/** The sides of the small square copy, and the longest side of the full-size one. */
const smallSide = 160;
const fullSide = 1200;

/** Makes both copies of a picture: upright, and without the phone's hidden data. */
export function makeCopies(picture: Uint8Array) {
  // Only JPEG, which is all the app sends: each format read is another way in.
  const settings = new MagickReadSettings({ format: MagickFormat.Jpeg });
  return ImageMagick.read(picture, settings, (image) => {
    // Before stripping, which also loses which way up it goes.
    image.autoOrient();
    image.strip();

    const fullSize = new MagickGeometry(fullSide, fullSide);
    fullSize.greater = true;
    image.resize(fullSize);
    const full = toJpeg(image, 85);

    const covering = new MagickGeometry(smallSide, smallSide);
    covering.fillArea = true;
    // Much quicker than resize when shrinking this far.
    image.thumbnail(covering);
    image.crop(smallSide, smallSide, Gravity.Center);
    image.resetPage();
    const small = toJpeg(image, 50);

    return { small, full };
  });
}

function toJpeg(image: IMagickImage, quality: number) {
  image.quality = quality;
  // Copied, because the library reuses its own memory.
  return image.write(MagickFormat.Jpeg, (bytes) => new Uint8Array(bytes));
}

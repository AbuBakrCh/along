import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import {
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
  type ImagePickerOptions,
} from 'expo-image-picker';

const options: ImagePickerOptions = { mediaTypes: 'images', allowsEditing: true, aspect: [1, 1] };

/** The longest side the server keeps, so sending more would waste their data. */
const longestSide = 1200;

/** Lets someone take or choose a picture. Null if they change their mind. */
export async function choosePicture(from: 'camera' | 'phone') {
  if (from === 'camera' && !(await requestCameraPermissionsAsync()).granted) {
    throw new Error('Let Along use the camera in your phone’s settings, then try again.');
  }
  const picked = await (from === 'camera'
    ? launchCameraAsync(options)
    : launchImageLibraryAsync(options));
  if (picked.canceled) return null;
  return toJpeg(picked.assets[0].uri);
}

/** Phones save pictures in several formats; the server takes only JPEG. */
async function toJpeg(uri: string) {
  const image = await ImageManipulator.manipulate(uri, {
    maxWidth: longestSide,
    maxHeight: longestSide,
  }).renderAsync();
  const { base64 } = await image.saveAsync({
    format: SaveFormat.JPEG,
    compress: 0.9,
    base64: true,
  });
  if (!base64) throw new Error('That picture couldn’t be read. Try another.');
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0)).buffer;
}

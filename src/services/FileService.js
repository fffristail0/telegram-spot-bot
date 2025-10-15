import fs from 'fs/promises';
import path from 'path';
import axios from 'axios';
import { v4 as uuidv4 } from 'uuid';

export async function savePhotoLocally(fileUrl, userId) {
  const response = await axios.get(fileUrl, { responseType: 'arraybuffer' });
  const buffer = Buffer.from(response.data);

  const folder = path.resolve('./uploads', String(userId));
  await fs.mkdir(folder, { recursive: true });

  const fileName = `${uuidv4()}.jpg`;
  const filePath = path.join(folder, fileName);

  await fs.writeFile(filePath, buffer);
  return filePath;
}
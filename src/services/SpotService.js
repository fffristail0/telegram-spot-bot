import { Firebase } from '../db/Firebase.js';

export class SpotService {
  constructor() {
    this.collection = Firebase.db.collection('spots');
  }

  async addSpot({ userId, name, location, photoPath }) {
    const ref = await this.collection.add({
      userId,
      name,
      location: location || null,
      photoPath: photoPath || null,
      createdAt: Date.now(),
    });
    return ref.id;
  }

  async getSpotsByUser(userId) {
    const snapshot = await this.collection.where('userId', '==', userId).get();
    if (snapshot.empty) return [];
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  }

  // Возвращает объект { deleted: true, photoPath } или выбрасывает ошибку
  async deleteSpot(spotId) {
    const docRef = this.collection.doc(spotId);
    const doc = await docRef.get();

    if (!doc.exists) {
      return { deleted: false, reason: 'not_found' };
    }

    const data = doc.data();
    const photoPath = data.photoPath || null;

    // Удаляем документ из Firestore
    await docRef.delete();

    // Если есть локальный файл — удаляем
    if (photoPath) {
      try {
        // Делаем путь абсолютным на всякий случай
        const resolved = path.resolve(photoPath);
        if (fsSync.existsSync(resolved)) {
          await fs.unlink(resolved);
          console.log(`🗑 Удалено локальное фото: ${resolved}`);
        } else {
          console.log(`⚠️ Файл не найден для удаления: ${resolved}`);
        }
      } catch (err) {
        // Логируем, но не блокируем удаление из БД (DB уже удалена)
        console.error('Ошибка при удалении локального фото:', err);
        // Можно возвращать информацию об ошибке, если хочется
        return { deleted: true, photoPath, photoDeleted: false, error: err.message };
      }
    }

    return { deleted: true, photoPath, photoDeleted: !!photoPath };
  }
}
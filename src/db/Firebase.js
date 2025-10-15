import admin from 'firebase-admin';
import fs from 'fs';
import { config } from '../config/config.js';

export class Firebase {
  static db;

  static init() {
    if (!fs.existsSync(config.firebaseKeyPath)) {
      throw new Error(`Firebase key not found at ${config.firebaseKeyPath}`);
    }

    const serviceAccount = JSON.parse(fs.readFileSync(config.firebaseKeyPath, 'utf-8'));

    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });

    this.db = admin.firestore();
    console.log('✅ Firestore connected');
  }
}
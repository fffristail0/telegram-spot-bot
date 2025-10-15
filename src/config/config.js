import dotenv from 'dotenv';
dotenv.config();

export const config = {
    botToken: process.env.BOT_TOKEN,
    firebaseKeyPath: process.env.FIREBASE_KEY_PATH,
};
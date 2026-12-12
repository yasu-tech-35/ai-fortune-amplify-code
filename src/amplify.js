import { Amplify } from 'aws-amplify';
import { generateClient } from 'aws-amplify/data';
import { uploadData, getUrl } from 'aws-amplify/storage';
import outputs from '../amplify_outputs.json';

// 必ず generateClient() より先に Amplify の初期設定を実行する
Amplify.configure(outputs);

// DynamoDB（AppSync GraphQL API）操作用の共通クライアントを生成
export const client = generateClient();

/**
 * 画像保存処理の分岐用関数
 * @param {File} file - 保存する画像ファイル
 * @param {string} fileName - 保存するファイル名（例: 1732425600000_0.jpg）
 * @param {boolean} useS3Storage - Amazon S3 を利用するかどうか（false の場合は Base64 化）
 * @returns {Promise<string>} S3 のファイルパス（または Base64 文字列）
 */
export async function saveImage(file, fileName, useS3Storage = false) {
  if (useS3Storage) {
    // 【Amazon S3 へアップロード】
    // identityId を自動解決してログインユーザー専用フォルダへ保存
    const result = await uploadData({
      path: ({ identityId }) => `fortunes/${identityId}/${fileName}`,
      data: file,
      options: {
        contentType: file.type,
      },
    }).result;

    // 保存された S3 上のパスを返す
    return result.path;
  } else {
    // 【軽量テスト用: Base64 に変換して文字列として保持】
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = (error) => reject(error);
      reader.readAsDataURL(file);
    });
  }
}

/**
 * 保存された画像URLまたはS3パスを画面表示用のURLに変換するヘルパー関数
 * @param {string} pathOrBase64 - DBに保存されている画像文字列
 * @returns {Promise<string>} <img>タグのsrcにそのまま渡せるURL
 */
export async function resolveImageUrl(pathOrBase64) {
  if (!pathOrBase64) return '';

  // Base64（data:image/...）の場合はそのまま返す
  if (pathOrBase64.startsWith('data:')) {
    return pathOrBase64;
  }

  // S3 パスの場合は一時的な署名付き閲覧URLを取得して返す
  const linkToStorageFile = await getUrl({
    path: pathOrBase64,
  });

  return linkToStorageFile.url.toString();
}
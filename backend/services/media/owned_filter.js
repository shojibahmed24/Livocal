/** Filters media URLs to those actually owned by a given user. */

export function createOwnedMediaFilter({ getFirestore, isMediaOwnedByUid } = {}) {
  async function filterOwnedMediaUrls(uid, urls) {
    const owned = [];
    for (const url of urls) {
      if (
        await isMediaOwnedByUid({
          firestore: getFirestore(),
          uid,
          url,
        })
      ) {
        owned.push(url);
      }
    }
    return owned;
  }

  return { filterOwnedMediaUrls };
}

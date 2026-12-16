# VESTRA Fashion Gallery — setup notes

## Public route
- Public collection URL: `/fashion-gallery`
- Published items are stored in the separate Firestore collection `fashionGallery`.
- Student projects remain in `projects` and private user data remains in `users/{uid}`; the gallery never reads those collections.
- Images are uploaded to the existing Cloudinary unsigned preset in `vestra/fashion-gallery`; only the resulting secure URL and metadata are stored in Firestore.

## Admin access
The gallery management controls are intentionally hidden unless the signed-in Firebase user has the custom token claim `admin: true`. Firestore rules enforce the same claim; changing a client-side profile field cannot grant access.

Set the claim from a trusted server using Firebase Admin SDK (never from the browser):

```js
await getAuth().setCustomUserClaims('<ADMIN_FIREBASE_UID>', { admin: true })
```

After setting the claim, the administrator must sign out and sign in again (or force-refresh the ID token) before the gallery displays management controls.

## Deployment checklist
1. Publish the repository's updated `firestore.rules` in Firebase Console → Firestore Database → Rules.
2. Assign the `admin` custom claim only to the intended administrator UID using a trusted Admin SDK environment.
3. Verify the Cloudinary unsigned upload preset `vestra_student_uploads` allows image uploads to the `vestra/fashion-gallery` folder.
4. Deploy the Vercel preview and test public read, admin publish/delete, and guest-to-authenticated virtual try-on handoff.
5. The gallery image is loaded into the existing Virtual Try-On garment input automatically; camera processing still requires the existing Decart configuration and user consent.

Do not grant admin claims based only on email or a browser-controlled Firestore profile field.

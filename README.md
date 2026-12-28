# auto-tab
chrome browser extension to automatically group tabs

## Releasing

1. Bump `version` in `manifest.json` and merge it to `main`.
2. Tag that commit with the same version and push the tag:

   ```bash
   git tag v1.1 && git push origin v1.1
   ```

The release workflow runs the tests, attaches `auto-tab.zip` to a GitHub release, uploads it to the Chrome Web Store and submits it for review. The store refuses a version that isn't higher than the last upload.

### Chrome Web Store setup

Publishing is skipped until this is done once.

1. The API can't create listings. Run `node --run package` and upload `auto-tab.zip` in the [developer dashboard](https://chrome.google.com/webstore/devconsole), fill out the Store listing and Privacy tabs, and submit it. The Google account needs 2-step verification.
2. Create a Google Cloud project, then run this in [Cloud Shell](https://shell.cloud.google.com) to let this repo's tag builds act as a service account, without storing a key:

   ```bash
   PROJECT_ID=your-project-id
   REPO=HarNys/auto-tab

   gcloud config set project "$PROJECT_ID"
   gcloud services enable chromewebstore.googleapis.com iamcredentials.googleapis.com sts.googleapis.com
   gcloud iam service-accounts create chrome-web-store
   gcloud iam workload-identity-pools create github --location=global
   gcloud iam workload-identity-pools providers create-oidc auto-tab \
     --location=global --workload-identity-pool=github \
     --issuer-uri=https://token.actions.githubusercontent.com \
     --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
     --attribute-condition="assertion.repository == '$REPO' && assertion.ref_type == 'tag'"

   POOL=$(gcloud iam workload-identity-pools describe github --location=global --format='value(name)')
   gcloud iam service-accounts add-iam-policy-binding \
     "chrome-web-store@$PROJECT_ID.iam.gserviceaccount.com" \
     --role=roles/iam.workloadIdentityUser \
     --member="principalSet://iam.googleapis.com/$POOL/attribute.repository/$REPO"

   echo "GCP_WORKLOAD_IDENTITY_PROVIDER=$POOL/providers/auto-tab"
   echo "GCP_SERVICE_ACCOUNT=chrome-web-store@$PROJECT_ID.iam.gserviceaccount.com"
   ```

3. Add the service account's email under Account in the developer dashboard.
4. Add these as repository variables in GitHub, under Settings → Secrets and variables → Actions → Variables:
   - `GCP_WORKLOAD_IDENTITY_PROVIDER` and `GCP_SERVICE_ACCOUNT`, printed above
   - `CWS_PUBLISHER_ID`, from Publisher → Settings in the dashboard
   - `CWS_ITEM_ID`, from the listing's Package tab

import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSubmission} from '../content/breeder-intake.mjs';
const cases=[
  [
    {
      "submissionId": "example-pending",
      "status": "pending_review",
      "breeders": [
        {
          "id": "example-breeder",
          "displayName": "Example breeder (placeholder)",
          "permissionEvidence": "Replace with actual permission record"
        }
      ],
      "line": {
        "name": "Example line",
        "edition": "Unknown edition",
        "pedigreeStatus": "unknown",
        "maternal": null,
        "paternal": null,
        "proposedTypes": []
      },
      "artwork": {
        "status": "not_submitted"
      }
    },
    0
  ],
  [
    {
      "submissionId": "example-pending",
      "status": "approved",
      "breeders": [
        {
          "id": "example-breeder",
          "displayName": "Example breeder (placeholder)",
          "permissionEvidence": "Replace with actual permission record"
        }
      ],
      "line": {
        "name": "Example line",
        "edition": "Unknown edition",
        "pedigreeStatus": "unknown",
        "maternal": null,
        "paternal": null,
        "proposedTypes": []
      },
      "artwork": {
        "status": "not_submitted"
      }
    },
    1
  ],
  [
    {
      "submissionId": "example-pending",
      "status": "pending_review",
      "breeders": [
        {
          "id": "example-breeder",
          "displayName": "Example breeder (placeholder)",
          "permissionEvidence": "Replace with actual permission record"
        }
      ],
      "line": {
        "name": "Example line",
        "edition": "Unknown edition",
        "pedigreeStatus": "unknown",
        "maternal": null,
        "paternal": null,
        "proposedTypes": []
      },
      "artwork": {
        "status": "not_submitted"
      },
      "collectorId": "999"
    },
    1
  ],
  [
    {
      "submissionId": "example-pending",
      "status": "pending_review",
      "breeders": [],
      "line": {
        "name": "Example line",
        "edition": "Unknown edition",
        "pedigreeStatus": "unknown",
        "maternal": null,
        "paternal": null,
        "proposedTypes": []
      },
      "artwork": {
        "status": "not_submitted"
      }
    },
    1
  ],
  [
    {
      "submissionId": "example-pending",
      "status": "pending_review",
      "breeders": [
        {
          "id": "example-breeder",
          "displayName": "Example breeder (placeholder)",
          "permissionEvidence": "Replace with actual permission record"
        }
      ],
      "line": {
        "name": "Example line",
        "edition": "Unknown edition",
        "pedigreeStatus": "verified",
        "maternal": null,
        "paternal": null,
        "proposedTypes": []
      },
      "artwork": {
        "status": "not_submitted"
      }
    },
    1
  ],
  [
    {
      "submissionId": "example-pending",
      "status": "pending_review",
      "breeders": [
        {
          "id": "example-breeder",
          "displayName": "Example breeder (placeholder)",
          "permissionEvidence": "Replace with actual permission record"
        }
      ],
      "line": {
        "name": "Example line",
        "edition": "Unknown edition",
        "pedigreeStatus": "unknown",
        "maternal": null,
        "paternal": null,
        "proposedTypes": [
          "gas",
          "gas"
        ]
      },
      "artwork": {
        "status": "not_submitted"
      }
    },
    1
  ],
  [
    {
      "submissionId": "example-pending",
      "status": "pending_review",
      "breeders": [
        {
          "id": "example-breeder",
          "displayName": "Example breeder (placeholder)",
          "permissionEvidence": "Replace with actual permission record"
        }
      ],
      "line": {
        "name": "Example line",
        "edition": "Unknown edition",
        "pedigreeStatus": "unknown",
        "maternal": null,
        "paternal": null,
        "proposedTypes": []
      },
      "artwork": {
        "status": "permission_documented"
      }
    },
    1
  ]
];
for(const [i,[input,count]] of cases.entries())test('intake case '+i,()=>assert.equal(validateSubmission(input).length,count));

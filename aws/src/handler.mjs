import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  TransactWriteCommand
} from '@aws-sdk/lib-dynamodb';
import { createHandler } from './handler-core.mjs';

function createDynamoRepository(tableName) {
  const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));

  return {
    async recordListen(listen) {
      const stationValues = {
        ':stationId': listen.stationId,
        ':stationName': listen.stationName,
        ':stationUrl': listen.stationUrl,
        ':favicon': listen.favicon,
        ':stationCountry': listen.stationCountry,
        ':expiresAt': listen.expiresAt,
        ':one': 1
      };
      const update = bucketKey => ({
        Update: {
          TableName: tableName,
          Key: {
            PK: bucketKey,
            SK: `STATION#${listen.stationId}`
          },
          UpdateExpression: 'SET stationId = :stationId, stationName = :stationName, stationUrl = :stationUrl, favicon = :favicon, stationCountry = :stationCountry, expiresAt = :expiresAt ADD plays :one',
          ExpressionAttributeValues: stationValues
        }
      });

      const writes = [
        {
          Put: {
            TableName: tableName,
            Item: {
              PK: `EVENT#${listen.eventId}`,
              SK: 'LISTEN',
              expiresAt: listen.expiresAt
            },
            ConditionExpression: 'attribute_not_exists(PK)'
          }
        },
        update(`GLOBAL#${listen.day}`)
      ];

      if (listen.country) {
        writes.push(update(`COUNTRY#${listen.country}#${listen.day}`));
      }

      try {
        await client.send(new TransactWriteCommand({ TransactItems: writes }));
        return { duplicate: false };
      } catch (error) {
        const existingEvent = await client.send(new GetCommand({
          TableName: tableName,
          Key: {
            PK: `EVENT#${listen.eventId}`,
            SK: 'LISTEN'
          },
          ConsistentRead: true
        }));
        if (existingEvent.Item) return { duplicate: true };
        throw error;
      }
    },

    async recordPlaybackFailure(failure) {
      const failureValues = {
        ':stationId': failure.stationId,
        ':stationName': failure.stationName,
        ':stationUrl': failure.stationUrl,
        ':favicon': failure.favicon,
        ':stationCountry': failure.stationCountry,
        ':failureType': failure.failureType,
        ':expiresAt': failure.expiresAt,
        ':one': 1
      };
      const writes = [
        {
          Put: {
            TableName: tableName,
            Item: {
              PK: `FAILURE_EVENT#${failure.eventId}`,
              SK: 'PLAYBACK_FAILURE',
              expiresAt: failure.expiresAt
            },
            ConditionExpression: 'attribute_not_exists(PK)'
          }
        },
        {
          Update: {
            TableName: tableName,
            Key: {
              PK: `FAILURE#${failure.day}`,
              SK: `STATION#${failure.stationId}#${failure.failureType}`
            },
            UpdateExpression: 'SET stationId = :stationId, stationName = :stationName, stationUrl = :stationUrl, favicon = :favicon, stationCountry = :stationCountry, failureType = :failureType, expiresAt = :expiresAt ADD failures :one',
            ExpressionAttributeValues: failureValues
          }
        }
      ];

      try {
        await client.send(new TransactWriteCommand({ TransactItems: writes }));
        return { duplicate: false };
      } catch (error) {
        const existingEvent = await client.send(new GetCommand({
          TableName: tableName,
          Key: {
            PK: `FAILURE_EVENT#${failure.eventId}`,
            SK: 'PLAYBACK_FAILURE'
          },
          ConsistentRead: true
        }));
        if (existingEvent.Item) return { duplicate: true };
        throw error;
      }
    },

    async getDay(bucketKey) {
      const items = [];
      let exclusiveStartKey;

      do {
        const parameters = {
          TableName: tableName,
          KeyConditionExpression: 'PK = :bucketKey AND begins_with(SK, :stationPrefix)',
          ExpressionAttributeValues: {
            ':bucketKey': bucketKey,
            ':stationPrefix': 'STATION#'
          }
        };
        if (exclusiveStartKey) parameters.ExclusiveStartKey = exclusiveStartKey;
        const result = await client.send(new QueryCommand(parameters));
        items.push(...(result.Items || []));
        exclusiveStartKey = result.LastEvaluatedKey;
      } while (exclusiveStartKey);

      return items;
    }
  };
}

let handler;

export async function lambdaHandler(event) {
  if (!handler) {
    const tableName = process.env.RANKINGS_TABLE;
    if (!tableName) throw new Error('Falta la variable RANKINGS_TABLE.');
    handler = createHandler({ repository: createDynamoRepository(tableName) });
  }

  return handler(event);
}

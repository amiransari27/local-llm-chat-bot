import { ObjectId } from "mongodb";

export class TaskRepository {
  constructor(db) {
    this.collection = db.collection("tasks");
  }

  async ensureIndexes() {
    await Promise.all([
      this.collection.createIndex({ created_at: -1 }),
      this.collection.createIndex({ status: 1 }),
      this.collection.createIndex({ request_hash: 1 }, { unique: true, sparse: true })
    ]);
  }

  async create(task, requestHash) {
    const document = {
      ...task,
      ...(requestHash ? { request_hash: requestHash } : {})
    };

    const result = await this.collection.insertOne(document);
    return { ...document, _id: result.insertedId };
  }

  async findByRequestHash(requestHash) {
    if (!requestHash) {
      return null;
    }

    return this.collection.findOne({ request_hash: requestHash });
  }

  async list(filters = {}) {
    const query = {};

    if (filters.status) {
      query.status = filters.status;
    }

    return this.collection.find(query).sort({ created_at: -1 }).toArray();
  }

  async updateStatus(id, status) {
    if (!ObjectId.isValid(id)) {
      return null;
    }

    const result = await this.collection.findOneAndUpdate(
      { _id: new ObjectId(id) },
      { $set: { status } },
      { returnDocument: "after" }
    );

    return result;
  }

  async delete(id) {
    if (!ObjectId.isValid(id)) {
      return null;
    }

    const result = await this.collection.findOneAndDelete({ _id: new ObjectId(id) });
    return result;
  }
}

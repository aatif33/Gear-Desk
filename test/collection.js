import { ObjectId } from "mongodb";
export function collection() {
  const rows = [];
  const match = (filter) => (row) =>
    Object.keys(filter).every((k) => String(row[k]) === String(filter[k]));
  return {
    async createIndex() {},
    find: () => ({ sort: () => ({ toArray: () => rows.slice() }) }),
    async findOne(filter) {
      const row = rows.find(match(filter));
      return row && { ...row };
    },
    async insertOne(row) {
      if (
        rows.some((x) => (row.tag ? x.tag === row.tag : x.email === row.email))
      )
        throw Object.assign(Error(), { code: 11000 });
      rows.push({ ...row, _id: new ObjectId() });
    },
    async insertMany(items) {
      for (const item of items) await this.insertOne(item);
    },
    async updateOne(filter, update) {
      const row = rows.find(match(filter));
      if (row) Object.assign(row, update.$set);
      return { matchedCount: row ? 1 : 0 };
    },
  };
}

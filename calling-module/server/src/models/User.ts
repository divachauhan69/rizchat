import mongoose, { Schema } from "mongoose";

export interface DemoUserDoc {
  _id: mongoose.Types.ObjectId;
  username: string;
  email: string;
  displayName: string;
  avatarUrl?: string;
  passwordHash: string;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<DemoUserDoc>(
  {
    username: { type: String, required: true, unique: true, trim: true, minlength: 2, maxlength: 32 },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },
    displayName: { type: String, required: true, trim: true, minlength: 1, maxlength: 60 },
    avatarUrl: { type: String, trim: true, maxlength: 500 },
    passwordHash: { type: String, required: true },
  },
  { timestamps: true }
);

export const DemoUserModel =
  (mongoose.models.DemoCallingUser as mongoose.Model<DemoUserDoc>) ||
  mongoose.model<DemoUserDoc>("DemoCallingUser", userSchema);

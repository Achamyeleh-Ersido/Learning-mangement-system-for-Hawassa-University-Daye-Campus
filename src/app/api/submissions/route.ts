import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { authOptions } from "@/lib/auth"
import { dbConnect } from "@/lib/dbConnect"
import { Submission } from "@/models/submission"
import { Assignment } from "@/models/assignment"
import { Course } from "@/models/course"
import { notifyUser } from "@/lib/notifications"

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { assignmentId, fileUrl } = await req.json()

  await dbConnect()

  const submission = await Submission.create({
    assignmentId,
    studentId: session.user.id,
    fileUrl,
    graded: false,
  })

  // Notify the teacher about the new submission
  try {
    const assignment = await Assignment.findById(assignmentId).populate("courseId", "teacher name").lean()
    if (assignment?.courseId?.teacher) {
      await notifyUser({
        userId: assignment.courseId.teacher.toString(),
        userRole: "teacher",
        type: "assignment_submitted",
        title: `New assignment submission`,
        body: `A student has submitted an assignment for "${assignment.title}" in "${assignment.courseId.name}"`,
        link: `/teacher/courses/${assignment.courseId._id}/assignments`,
        courseId: assignment.courseId._id.toString(),
        data: { assignmentId, submissionId: submission._id.toString() },
      })
    }
  } catch (error) {
    console.error("Failed to notify teacher about assignment submission:", error)
  }

  return NextResponse.json(submission)
}
export async function GET(req: Request) {
  try {
    await dbConnect()

    const { searchParams } = new URL(req.url)
    const courseId = searchParams.get("courseId")

    if (!courseId) {
      return NextResponse.json({ error: "CourseId required" }, { status: 400 })
    }

    // 1️⃣ Get assignments in this course
    const assignments = await Assignment.find({ courseId }).select("_id")

    const assignmentIds = assignments.map(a => a._id)

    // 2️⃣ Get submissions for those assignments
    const submissions = await Submission.find({
      assignmentId: { $in: assignmentIds }
    })
      .populate("studentId", "name email")
      .populate("assignmentId", "title")
      .lean()

    return NextResponse.json(submissions)

  } catch (error) {
    console.error(error)
    return NextResponse.json({ error: "Failed to fetch submissions" }, { status: 500 })
  }
}
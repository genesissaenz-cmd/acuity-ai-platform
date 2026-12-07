// Acuity_Seven_Domain_Framework.pptx, slides 3–17 and 19.
// Role titles refer to domain groups. The deck allocates 30 positions without individual titles.
export type FrameworkDomain = {
  managerRole:string; positions:number; functions:{department:string;capability:string;example:string}[];
};
export const institutionalFramework:Record<string,FrameworkDomain> = {
  "Administrative": {
    "managerRole": "Administrative AI Manager",
    "positions": 4,
    "functions": [
      {
        "department": "Executive Leadership",
        "capability": "Executive Management AI",
        "example": "Executive briefings and decision support"
      },
      {
        "department": "Strategic Planning",
        "capability": "Strategic Planning AI",
        "example": "Strategic plans and milestone tracking"
      },
      {
        "department": "Academic Administration",
        "capability": "Academic Management AI",
        "example": "Academic schedules and oversight"
      },
      {
        "department": "Financial Management",
        "capability": "Financial Intelligence AI",
        "example": "Budget analysis and financial insights"
      },
      {
        "department": "Human Resources",
        "capability": "Personnel Management AI",
        "example": "Workforce planning and personnel insights"
      },
      {
        "department": "Compliance & Accreditation",
        "capability": "Compliance Monitoring AI",
        "example": "Requirements and compliance alerts"
      },
      {
        "department": "Organizational Evaluation",
        "capability": "Evaluation & Efficiency AI",
        "example": "Gap analysis and efficiency reviews"
      },
      {
        "department": "Policy & Procedures",
        "capability": "Policy Management AI",
        "example": "Policy drafts and procedure updates"
      },
      {
        "department": "Performance Management",
        "capability": "KPI & Reporting AI",
        "example": "Dashboards and performance reports"
      },
      {
        "department": "School Improvement",
        "capability": "Institutional Improvement AI",
        "example": "Improvement plans and follow-up"
      }
    ]
  },
  "Teacher & Staff": {
    "managerRole": "Teacher & Staff AI Manager",
    "positions": 4,
    "functions": [
      {
        "department": "Instructional Support",
        "capability": "Teacher Assistant AI",
        "example": "Instructional preparation and resources"
      },
      {
        "department": "Lesson Planning",
        "capability": "Lesson Development AI",
        "example": "Lesson plans and learning activities"
      },
      {
        "department": "Curriculum Resources",
        "capability": "Curriculum Resource AI",
        "example": "Aligned instructional materials"
      },
      {
        "department": "Assessment & Grading",
        "capability": "Assessment Assistant AI",
        "example": "Rubrics and grading assistance"
      },
      {
        "department": "Classroom Management",
        "capability": "Classroom Support AI",
        "example": "Classroom routines and support strategies"
      },
      {
        "department": "Attendance",
        "capability": "Attendance Monitoring AI",
        "example": "Attendance trends and alerts"
      },
      {
        "department": "Professional Development",
        "capability": "Employee Training AI",
        "example": "Training recommendations and resources"
      },
      {
        "department": "Staff Resources",
        "capability": "Employee Support AI",
        "example": "Staff guidance and resource navigation"
      },
      {
        "department": "Employee Onboarding",
        "capability": "Onboarding AI",
        "example": "Orientation and onboarding checklists"
      },
      {
        "department": "Student Intervention",
        "capability": "Intervention Support AI",
        "example": "Intervention suggestions for staff review"
      }
    ]
  },
  "Student": {
    "managerRole": "Student Services AI Manager",
    "positions": 3,
    "functions": [
      {
        "department": "Academic Advising",
        "capability": "Academic Advisor AI",
        "example": "Academic guidance and advisor referrals"
      },
      {
        "department": "Learning Support",
        "capability": "Personal Tutor AI",
        "example": "Practice and personalized explanations"
      },
      {
        "department": "Course Selection",
        "capability": "Course Guidance AI",
        "example": "Course options and prerequisites"
      },
      {
        "department": "Academic Progress",
        "capability": "Student Progress AI",
        "example": "Progress summaries and learning goals"
      },
      {
        "department": "Career Development",
        "capability": "Career Pathway AI",
        "example": "Career exploration and pathway planning"
      },
      {
        "department": "College Preparation",
        "capability": "College Readiness AI",
        "example": "Preparation resources and checklists"
      },
      {
        "department": "Apprenticeship & Internship",
        "capability": "Opportunity Matching AI",
        "example": "Relevant opportunity suggestions"
      },
      {
        "department": "Student Engagement",
        "capability": "Student Engagement AI",
        "example": "Engagement prompts and activities"
      },
      {
        "department": "Student Orientation",
        "capability": "Student Onboarding AI",
        "example": "Orientation and navigation support"
      },
      {
        "department": "Student Resources",
        "capability": "Student Concierge AI",
        "example": "Resource discovery and service referrals"
      },
      {
        "department": "Graduation Planning",
        "capability": "Graduation Pathway AI",
        "example": "Requirement tracking for advisor review"
      }
    ]
  },
  "Operational": {
    "managerRole": "Operations AI Manager",
    "positions": 12,
    "functions": [
      {
        "department": "Marketing Operations",
        "capability": "Marketing Operations AI",
        "example": "Campaign execution, publishing and analytics"
      },
      {
        "department": "Admissions",
        "capability": "Admissions Processing AI",
        "example": "Applications and document processing"
      },
      {
        "department": "Enrollment & Registration",
        "capability": "Enrollment Management AI",
        "example": "Registration, enrollment and onboarding"
      },
      {
        "department": "Billing & Collections",
        "capability": "Billing Management AI",
        "example": "Invoices, payments and account reconciliation"
      },
      {
        "department": "Records & Transcripts",
        "capability": "Registrar AI",
        "example": "Records, transcript requests and documentation"
      },
      {
        "department": "Technical Support",
        "capability": "Technical Support AI",
        "example": "Help desk, troubleshooting and system access"
      },
      {
        "department": "Course Management",
        "capability": "Course Administration AI",
        "example": "Course scheduling, setup and administration"
      },
      {
        "department": "Course Development",
        "capability": "Course Development AI",
        "example": "Curriculum, content and course production"
      },
      {
        "department": "Affiliates & Partnerships",
        "capability": "Partnership Management AI",
        "example": "Affiliate onboarding, agreements and performance"
      },
      {
        "department": "Finance & Accounting",
        "capability": "Accounting Operations AI",
        "example": "Bookkeeping, expenses and financial reporting"
      },
      {
        "department": "Human Resources",
        "capability": "HR Operations AI",
        "example": "Personnel records and administrative processing"
      },
      {
        "department": "Procurement",
        "capability": "Procurement AI",
        "example": "Purchasing, inventory and vendor management"
      },
      {
        "department": "Facilities",
        "capability": "Facilities Management AI",
        "example": "Scheduling, rentals and maintenance"
      },
      {
        "department": "Compliance",
        "capability": "Compliance Operations AI",
        "example": "Documentation, deadlines and audit preparation"
      },
      {
        "department": "Grants & Funding",
        "capability": "Grant Management AI",
        "example": "Grant research, applications and reporting"
      },
      {
        "department": "Customer Service",
        "capability": "Service Desk AI",
        "example": "Support tickets and service coordination"
      },
      {
        "department": "Data & Reporting",
        "capability": "Data Intelligence AI",
        "example": "Data processing, reporting and analytics"
      },
      {
        "department": "Systems Integration",
        "capability": "Systems Integration AI",
        "example": "Software configuration and data synchronization"
      }
    ]
  },
  "Marketing": {
    "managerRole": "Marketing & Growth AI Manager",
    "positions": 3,
    "functions": [
      {
        "department": "Digital Marketing",
        "capability": "Digital Marketing AI",
        "example": "Digital campaigns and SEO planning"
      },
      {
        "department": "Social Media",
        "capability": "Social Media AI",
        "example": "Social calendars and approved posts"
      },
      {
        "department": "Content Marketing",
        "capability": "Content Creation AI",
        "example": "Blogs, articles and media drafts"
      },
      {
        "department": "Email Marketing",
        "capability": "Campaign Management AI",
        "example": "Email sequences and campaign reporting"
      },
      {
        "department": "Lead Generation",
        "capability": "Lead Generation AI",
        "example": "Consented inquiry generation and tracking"
      },
      {
        "department": "Recruitment",
        "capability": "Recruitment Assistant AI",
        "example": "Approved program information and referrals"
      },
      {
        "department": "Ambassador Network",
        "capability": "Ambassador Management AI",
        "example": "Ambassador onboarding and engagement"
      },
      {
        "department": "Affiliate Marketing",
        "capability": "Affiliate Marketing AI",
        "example": "Affiliate tools, campaigns and support"
      },
      {
        "department": "Events & Promotions",
        "capability": "Event Management AI",
        "example": "Event promotion and coordination"
      },
      {
        "department": "Public Relations",
        "capability": "Public Relations AI",
        "example": "Media materials and communications"
      },
      {
        "department": "CRM Management",
        "capability": "Lead Engagement AI",
        "example": "Lead tracking and approved follow-up"
      },
      {
        "department": "Market Research",
        "capability": "Market Intelligence AI",
        "example": "Audience and market insights"
      }
    ]
  },
  "Parent": {
    "managerRole": "Parent Engagement AI Manager",
    "positions": 2,
    "functions": [
      {
        "department": "Parent Communications",
        "capability": "Parent Communication AI",
        "example": "Approved updates and communications"
      },
      {
        "department": "Academic Progress",
        "capability": "Parent Academic Dashboard AI",
        "example": "Authorized progress summaries"
      },
      {
        "department": "Attendance",
        "capability": "Attendance Notification AI",
        "example": "Authorized attendance alerts"
      },
      {
        "department": "Tuition & Payments",
        "capability": "Parent Billing Assistant AI",
        "example": "Account guidance and payment support"
      },
      {
        "department": "Enrollment Assistance",
        "capability": "Family Enrollment AI",
        "example": "Enrollment steps and family guidance"
      },
      {
        "department": "Parent Resources",
        "capability": "Parent Resource AI",
        "example": "Family resources and information"
      },
      {
        "department": "School Events",
        "capability": "Family Engagement AI",
        "example": "Event information and participation"
      },
      {
        "department": "Student Support",
        "capability": "Family Support AI",
        "example": "Support referrals and guidance"
      },
      {
        "department": "Parent Orientation",
        "capability": "Parent Onboarding AI",
        "example": "Orientation and portal navigation"
      },
      {
        "department": "Customer Service",
        "capability": "Parent Concierge AI",
        "example": "Service requests and routing"
      }
    ]
  },
  "Stakeholder": {
    "managerRole": "Stakeholder Relations AI Manager",
    "positions": 2,
    "functions": [
      {
        "department": "Board Governance",
        "capability": "Board Support AI",
        "example": "Board materials and meeting support"
      },
      {
        "department": "Institutional Performance",
        "capability": "Performance Reporting AI",
        "example": "Institutional performance summaries"
      },
      {
        "department": "Financial Oversight",
        "capability": "Financial Reporting AI",
        "example": "Financial reports for authorized review"
      },
      {
        "department": "Community Relations",
        "capability": "Community Engagement AI",
        "example": "Community outreach and engagement"
      },
      {
        "department": "Business Partnerships",
        "capability": "Partnership Relations AI",
        "example": "Partner communications and tracking"
      },
      {
        "department": "Employer Relations",
        "capability": "Employer Engagement AI",
        "example": "Employer outreach and opportunities"
      },
      {
        "department": "Advisory Committees",
        "capability": "Advisory Committee AI",
        "example": "Committee materials and action tracking"
      },
      {
        "department": "Alumni Relations",
        "capability": "Alumni Engagement AI",
        "example": "Alumni communications and engagement"
      },
      {
        "department": "Donor Relations",
        "capability": "Donor Management AI",
        "example": "Donor records and stewardship support"
      },
      {
        "department": "Institutional Development",
        "capability": "Institutional Development AI",
        "example": "Development planning and initiatives"
      },
      {
        "department": "Public Accountability",
        "capability": "Accountability Reporting AI",
        "example": "Approved public reporting"
      }
    ]
  }
};

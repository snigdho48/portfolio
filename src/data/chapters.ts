// Captions describe the actual captures in public/projects, in file order.
// Product walkthroughs are separate from the author's documented contributions.
export type Chapter = {
  category: string;
  accent: string;
  ink: string;
  intro: string;
  captions: string[];
  sections: [string,string][];
  portrait?: boolean;
};

export const chapters: Record<string,Chapter> = {
  braincount:{
    category:"Outdoor advertising", accent:"#ff99ce", ink:"#9c215b",
    intro:"How many people actually see a billboard? Braincount combines location data and IoT signals to measure outdoor campaigns across Bangladesh.",
    captions:["Outdoor campaign planning","Billboard visibility","Audience measurement","Campaign monitoring","Planning and location data","Map and audience insights"],
    sections:[
      ["From location to exposure","I built services that process location and IoT data to estimate audience exposure, reach and return on investment."],
      ["Tracking active campaigns","I designed REST APIs for configuration and reporting. Celery workers and Redis handled processing in the background while campaigns ran."],
      ["Keeping reports responsive","I tuned schemas and queries for concurrent campaigns, supported deployments and monitored the live platform with the operations team."]
    ]
  },
  papercable:{
    category:"Media analytics",accent:"#67e5ef",ink:"#00616c",
    intro:"Papercable brings publishing and engagement reports together so PR teams can follow a campaign from outreach to audience response.",
    captions:["Publishing platform","Publishing services","Platform features","Publishing workflow","Publishing packages","Partner publications"],
    sections:[
      ["Capturing engagement","I built pipelines to collect media engagement data and designed the database models for campaign performance and outreach."],
      ["Making the numbers useful","I built the reporting APIs and designed the frontend that connects campaign teams to live insights."]
    ]
  },
  maaty:{
    category:"Mobile commerce",accent:"#9fbfff",ink:"#234db2",portrait:true,
    intro:"A grocery shopping assistant for Qatar. Customers can ask for products, compare offers and earn Q Coins as they shop.",
    captions:["Grocery shopping","Personal shopping assistant","AI shopping assistant","Limited-time offers","Prices and promotions","Pickup and delivery"],
    sections:[
      ["Finding groceries","The Flutter app connects shoppers to a Django chat service. OpenAI and pgvector support the search for matching products."],
      ["From offers to delivery","Customers can compare promotions before choosing pickup or home delivery. An API handles inventory and orders."]
    ]
  },
  reachable:{
    category:"Programmatic advertising",accent:"#ffae78",ink:"#a54105",
    intro:"Reachable helps advertisers buy digital media across markets. Real-time bidding and automated optimization help them control costs and protect brand safety.",
    captions:["Reachable platform","Advertising products","Campaign tools","Click-through rate calculator","Brand campaigns"],
    sections:[
      ["Buying media","Advertisers use the demand-side platform to bid for impressions in real time and manage where their brands appear."],
      ["Measuring a response","The click-through rate calculator compares clicks with impressions, giving campaign teams a way to assess engagement."]
    ]
  },
  omnichannel:{
    category:"Campaign operations",accent:"#9fb9ff",ink:"#2648aa",
    intro:"One dashboard for ReachableAds, Google Ads and Meta. Teams can follow performance across accounts without switching reporting tools.",
    captions:["Account sign-in"],
    sections:[
      ["Connecting the channels","I built APIs to aggregate performance data from multiple advertising channels and worked on the frontend and backend for campaign planning and execution."],
      ["Watching campaigns run","I implemented real-time monitoring and optimized backend workflows to handle several campaigns at once."]
    ]
  },
  dbid:{
    category:"Digital identity",accent:"#dab1ff",ink:"#69239f",portrait:true,
    intro:"DBID helps people manage their identity, verify an account and follow an application from a phone.",
    captions:["Application list","Business records","Application progress","Frequently asked questions"],
    sections:[
      ["Account verification","I developed authentication and verification modules and designed how the backend stores and controls access to personal information."],
      ["Following an application","I connected backend services to the Flutter app and contributed to the identity checks and application tracking workflow."]
    ]
  },
  authentiqa:{
    category:"Product verification",accent:"#8fefd3",ink:"#006348",
    intro:"A QR code connects a product to its verification record. Authentiqa gives customers a public way to check it and brands a console for monitoring scans.",
    captions:["Authenticity check","Verification on a phone","Scan insights","Product and batch codes","Plans and pricing","Plan comparison","Public verification"],
    sections:[
      ["At the point of purchase","A customer scans a code to check authenticity through the public verification interface."],
      ["Behind the scan","Separate APIs handle core product information, QR codes and scan tracking. The administration console brings those records together."]
    ]
  },
  eddy:{
    category:"Editorial tools",accent:"#f5ca86",ink:"#86500c",
    intro:"Eddy is Papercable’s AI-assisted workspace for writing and publishing PR material, with support for Bangla input.",
    captions:["Writing workspace"],
    sections:[
      ["Research and drafting","The writing process starts with brand research and continues in a drafting workspace that supports Bangla."],
      ["Preparing to publish","Writers add media and review a preview before publishing the piece."]
    ]
  }
};


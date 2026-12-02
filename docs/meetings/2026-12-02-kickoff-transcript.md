# Kickoff meeting — raw transcript (2026-12-02)

Automatic speech-to-text of the team planning conversation. Speakers are not labeled, a few remarks about the sponsor have been removed (marked inline), and some words are mis-transcribed (e.g. "Superbase" = Supabase, "cloud" = Claude, "Rock lot" = likely Grok). See [the summary](2026-12-02-kickoff-summary.md) for the cleaned-up version.

---

```text
 yeah so we should we think about this from a demo perspective or from like
 functionality I think demo first I don't know this is it's a hack I think
 we leave so many really and like it doesn't guys like it doesn't have to be
 like I know we're talking about hanging off the code we don't have to hand off
 the code to get through the loon that's true others like once we're presenting
 to him
 [remarks about the sponsor removed] now between when we present and the final
 we don't know because of the time and it's not like he's gonna be like oh this isn't an expertly crafted piece of
 software this is from four college kids in two days yeah like he's the same I
 say we focus on low like as much as I'm like yeah like it'd be sick to make
 something workable but like you said we can just hard code in it'd be pretty fast
 hard because I can pull my engine that we've already built and then I think the
 biggest task would just be if and again maybe we just hard code and kind of
 flunk this too but if there's a way to do what you're talking about of like
 taking video input and turning that into binary or whatever it is right and that
 would be like is there any issue or is your engine open source like there any
 issue it's true it's not I don't know but like we'll tweak it a little bit
 because so the system is gonna be it'll be a little bit [remarks about the sponsor removed]
 I'm sure before we hand over
 stuff there will be some layer of like license I mean there's definitely
 outside of NBA but I but I do think that like I think if we change it I mean like
 just 20-second architecture create two or three synthetic data points entry
 points one of those is the visual learning which turns into data we just
 hard code that translation into the compiled engine yeah and then you and
 then all you have to do is create like the user interface layer on top of that
 that would be able to take a natural language question or an agent question
 and translate that into like some kind of statistical experiment but again we
 don't even have to necessarily build that we could part of that as well right I
 think in reality like final product would use actual reasoning probably an
 API or a local model right to like think through how we construct this experiment
 yeah but we could probably just hard code in like five to ten examples we're
 selling more of an idea than a product itself and it's just like I mean there
 was something like what are like what are like five things that we want to
 do like four or five things this is an idea that I hadn't said yet I think that
 it would be cool two minutes it's pretty fast it would be it'd be cool to have
 like a web interface in an icon interface that's kind of a chat feature
 like that there's a lot of people are doing that too and so I see like this
 with that chat interface like what what is one thing we want to do that can like
 provide me value it like good question maybe you model something like like hey
 like like hey like take a look at our past three months like how what's been
 good yeah like why have why hasn't X failed repeatedly or you could be like
 written my hey like over the next three months like we're planning staffing like
 how things been what do you predict is gonna happen
 staffing by 10% increase or like hey we just fired Joanna like what's gonna
 happen was she actually doing that we need to like I think you could come up
 with a good question yeah it would be like whoa that's cool I don't have a
 tool that can do anything like that right now and then you could create some
 kind of visual mock-up that looks really nice of like little chat is like yeah
 for sure running simulation we could like show some some yeah we see one or
 two like really good questions that show bring all this data together into like
 a very useful solutions unique like this this shouldn't just be like HR software
 you know it should be like it has access to HR software and like all the data
 from the hospital and it's able to like give you yeah HR conclusions on crack
 like it doesn't in it to some extent it doesn't matter right because if it's
 hosted on a local model the data yeah I think one thing we could say we don't
 build this one thing you could say is we can build super easy like an MCP that
 could plug into an existing like let's say that they're set up with Claude
 Enterprise at their clinic or something yeah so they all use Claude like it'd be
 really easy to create like a plug-in that wouldn't run to the simulation and
 so their natural chats with Claude can just use that as opposed to forcing them
 to use a separate tool yeah because I will say that is also a huge friction
 point and he'll probably appreciate this is like one more dashboard one more tool
 yeah it's like a it's a big red flag in medicine and health care so you know the
 more integrated you can make yes please yeah I'm recording I've been recording
 for the past six minutes yeah MCP edit is a huge that's easy that's like that's
 like 30 seconds yeah of work oh yeah it's like a busy but again it's like a
 buzzword like people yeah it is yeah and then we have the selling point of like
 yeah it's not another thing to keep track of yet another dashboard like you
 were saying because that is so annoying I built this Claude skill that animates
 like random random stuff for me like I built so I built a I built a I stole
 somebody's getting quiet I mean like not perfect but never needs it's cool I
 like it like as you scroll down a page yeah like slowly I could do that
 yeah do we have a repo set up now I know I actually just made a you may know nice
 kindra I assume it's just gonna be tied to each of your emails right yeah same
 email you shared with me is here you want it no just legal [remarks about the sponsor removed]
 yes why is your email Jake cuz I'd go by Jake really my parents I went by
 Jake in high school and then when I got to BYU like some girl started calling me
 Jay and I just like stuff she really give my GitHub
 yeah I just my email just that works are there any like supply chain issues I'm
 sure there are in healthcare yeah yeah that's probably too much I just I mean
 it could we could have helped solve them so that's what I love about the digital
 twin world it's like anything use cases like your town is like like that's a
 thing we would have like just takes another day but yeah like you could have
 it a track you know supplies supplies and logistics like yeah and if we're
 getting all this data if you have this and so it's like sensing all this stuff
 anyways supplies data inventory staffing scheduling like all of that is really
 easy because it's all logged right and all of it you can plug into so would
 this be a digital twin like the room like in this example or so this is
 actually what I was a little like are we just in the OR room or in the whole
 clinic and I think we did the whole clinic but I think we definitely focus
 on the OR and let's do that because think about it like all the metadata from
 large staffing scheduling or just etc is for the clinic as a whole which is totally relevant to the OR.
 And then you could do anything right if it's any specific to the operating room then it's not
 happening to most of the people who work in the rest of the hospital right now.
 I can pitch that, you can pitch that, you can do anything. That may sound too broad but it's true, vending machine parts are good.
 [remarks about the sponsor removed]
 You can do anything, simulate planning on plugging in, simulate two star ships, MCP, simulate vending machine parts, simulate, we should okay this would be funny like we probably should do this but in the video like
 it's like you can ask any question and then you type it in the chat interface
 like how would a revenue change if we did vending machine part search running a
 simulation? I love that, I love that, we're doing a simulation. Oh that's great, you should make way less money, I mean this is not a great idea. Do not do this, do not commoditize life saving surgeries, imagine you
 try to go get your vending machine heart for surgery and they're like oh sorry bro out of
 stock. You gotta wait, you gotta wait a couple more days. If you're re-stocked. You have your five hour limit, you just like stops while you're on the table. You can buy a Pepsi.
 Imagine like you you're at the vending machine, oh crap I clicked C6 instead of C5, now I'm like the universe is getting removed. Now I'm done in and you're my genius.
 I just wanted a double bypass, not my ovaries, see what I was going for, I was looking to get a nose job and now I'm on open heart surgery, no no, crazy, going in for heart surgery, now my heart is like fixed, alright, okay.
 Yeah, we just need to see about a secure engine and then we can build everything else around that within the interface that James is making.
 So because we're hard coding stuff, I'm probably just going to let thought figure out how to mix and match things. I think like the big tasks is like you need to create the synthetic data and I think
 like I don't know, I'll probably let you two handle the visual side of that. Yeah, well Jay can also do that because you do design. Do we want to try to like, no I meant like sorry like the computer vision stuff.
 I think it'd be super cool to be able to scan the room we're in and show like an actual simulation. Not for the lim demo but in the finals. I think that'd be super cool. If we can focus on the iOS or we do it ourselves and scan that room, that'd be cool. Are we hosting this on a database?
 We don't have one set up but we might need to probably. That's not a weird word. Yeah. Does anyone have like a quick memory of Superbase? I could open one from Superbase. Like how much storage are talking about? Is that tough? That's tough.
 Pretty cool. Yeah, that's super sick. Superbase pre-plan is pretty good. That is solid, yeah. I do have my pre-plan open right now. That's so tough, dude. Let's see what we got for this. Oh that's so tough.
 We just don't have a lot of storage. I have like a, how much do we need? That's what I'm wanting. Because I have like a computer with like a two terabyte drive I could just SSH into and we could just do stuff on there. Just for the sake of a demo I wouldn't mind.
 I don't know how to do that. I can do, it's not. Like can you connect all this stuff? Yeah. You can just like, I could host my own Superbase basically. Okay, we can do that. We can just use the computer, that'd be cool.
 Okay, let's do that. The engine. We can figure out the computer vision aspect. Yeah, so we just need like the different like data sets. It's like the whole corpus, right? So what's coming in? And then once we do that, like I can copy over the engine and like hard code.
 What type of inputs does it take? What does it actually calculate? What kind of like simulation are we doing?
 So it's basic like three dimensional Python modeling. So it's basically like literally runs billions of small probability calculations. But I guess to answer your question, like it's super variable. Like anything that can come in as a tag number is good to go.
 I can do a little research. I'll just I can do a little research to try and figure out like, hey, what would I do? So for the demo, yeah, and the output usually will come out.
 So I mean, you could probably do a lot of the way that we built it was the output comes out in like a JSON format, the agent to understand like what the results were. And then send that text to interpret that into language.
 But it's not hard to create like some sort of the presentation, I think is the same demo will scan the room, right? That's not novel.
 If I can just scan a room and see a copy of it in my phone, what I think is novel is that if we have a pipe on that gets an actual like simulation, like a digital twin link we're talking about.
 But how do we like actually show that in a demo setting, like one specific part? That would be the hard part, because then we'd have to actually build like the part where like you scan the room and then that actually like turns into something.
 Why don't we just go scan like one of the Tanner building rooms into a 3D, you know, model using your phone, we use computer vision to tag everything.
 And then our video, our little video, we can just be like, we scanned this room, and then here we're uploading the video or the 3D reconstruction, the agent parses that converts it into the input data for the engine, the engine, you know, runs the simulation, and then you have your JSON output, which is then returned to your doctor, your nurse.
 Would that work? Probably. What? So like scanning one of the rooms in the Tanner though is a lot different than like scanning an operating room.
 So like, like the scanning room of the Tanner is like a live room.
 What we're gonna say is like, this is like a feature that you could use to demo to new places, but once you actually implement and use your fixed cameras, your fixed cameras are obviously going to give you way better than what we just did.
 Yeah, it's like just proof of product.
 Yeah, you totally have to do that. Okay. Because it's just not sure why it's for the scope creep, like this is like an extra feature that almost takes away from like what we're trying to see.
 That's like, I feel like that's huge. What we're trying to sell is like, dude, like you have the hardware deployed. Yeah. Like, why don't we add like a really lightweight, not lightweight necessarily, but easy software.
 Yes. And add on that actually creates a lot more value that isn't as I'm thinking about this, like the most, the stuff, 5% of the stuff we've moved from so far is going to be like, by far the hardest thing to actually do.
 So I think let's just focus on like one specific scan as like our input data.
 Yeah, I think that's something to scan the room in real time and have that translate. I just don't know. You would want a tune model for that, especially within a specific setting.
 Well, let's just focus on having the synthetic input data for like a 3D, you know, let's just mock that.
 Yeah, let's get that done first. And then if we pay way more time, I think I just want him to really, because it's kind of hard, like we've sat around this table for 45 minutes trying to figure out exactly what it is.
 And I'm not even sure, but like, I think we don't want it to track from like, dude, like we're literally creating digital twin that has infinite implications for a business.
 Yeah. What does he actually do with the data?
 Dude, I, this guy, here's what his website says. Clinical notes, procedure codes, diagnoses, all extracted automatically from passive observation. No voice commands, no manual input.
 I don't know. Maybe this is stuff he's already doing. So we're creating an intelligent system or essentially like a brain for the entire clinic.
 I think, I think that's less of, I think the real big selling point is the digital twin thing. I think that's the most novel thing here.
 That's really, it's really impressive engineering. And I mean, that's literally what the guy said. He was like, like, whatever is the most impressive.
 I don't think anyone else can do it. Because I think anyone, anyone can say, hey, we're going to pass this camera data into cloud API and have it tell us stuff. But like, if you could actually like run some sort of take that data and make a simulation with which you can get like actionable insights that are novel.
 That's not like, yeah.
 So we take all the data. Yeah, we're getting too caught up on like scanning the room or just like, yeah, that's a simulation. I think digital twin.
 I think the other cell with this and Jay, this is largely for you as well as you're kind of pitching like the product vision is like, we're moving very quickly into an AI forward era where agents are making decisions.
 We're like trusting recommendations on decisions in like high risk environments like not necessarily like telling what to do, but for like operational decisions and logistics and scheduling and dispatch and all those other things.
 Like, I think that what this does is in many ways like the primary user here could actually be an agent, you know, as opposed to a person using the chat interface like this allows your agent system in the core to run experiments on.
 A fake world before it's the real. I love that. Which sounds like a dream. That's kind of the core idea. It has to be written. We're saying that reporting this.
 And I think that like, to some extent, like it's almost like a risk play to have like, it's very risky to trust an AI recommendation, whether you agree with that or not. Right.
 But technically speaking, like it's just a fabricated piece of reasoning based on input, you know. Yeah. But if you can go generate empirical data through a mathematical simulation, it almost adds a layer of trust.
 It does. It is still like not deterministic, but such as for sure. Like you're never I mean, you're never going to get deterministic output. But it's like I would trust that way more than just like, you know, rock lot. Hey, what should I do?
 Why? You know, yeah. In a way, it's kind of like a it's like a tool you could sell, which would just be simple, like MCP, you know, scale. What's the interest?
 It's like a thing. I don't even know. There's only one day. At least when I looked up, only one thing came up, which is probably why he needed that.
 The org dot com. Yes, I'm human.
 Yes. I love cloud skills, dude. Once you like build like six of them that are like really good and you can just call them like my life is as a designer, once I have like six good designs.
 I'm predicting this. [remarks about the sponsor removed]
 Did you like sandbox or? I had a good experience. Most people did. What did you make? We built a basically what we did is for selling.
 When a when a company is building on a commercial real estate like property, they have to give a full like basically 10 nine reports in contract reports to their investors every month.
 Okay. Yeah, we automated. So it's like automatic full like six page. Here's your construction update. Here's like everything that's happened. Here's like based off of the data. Here's everything that's going on. And then we automated delivered to the people.
 Uh, we sold to demo to use for their investor. That's for their smaller like startup companies. And then demo went on. But it was just almost like, they declared bankruptcy.
 How much did they buy it for? They bought it for 10. It wasn't a lot. Like me and my co founder at that point, we're just like, dude, like, that's cool. You didn't want to work on it anymore.
 It's like accident. It's cool. It's big. It's pretty tough. Good kids. We had a really good company.
 Who was it? She goes to UVU. But he's like one of my friends. I knew him. I knew him at high school. And I heard he was using sandbox and I call him. I was like, you're just working on this.
 And we started with something in funeral homes, like both old product for funeral homes. We actually built the software that the funeral home downtown is still kind of using for some other intake stuff.
 But like funeral homes are just really, really hard to sell to. And like super big. It's super low mode. They're all kind of building their own software.
 So he switched and then he wanted something for his resume for commercial. That was the reason. Now he's working for Sundance and he's like the head of their real estate organization.
 That's super cool. He's the good guy. So what are like our deliverables? I see this as three pieces. They're synthetic data sets.
 We were, but now we're not. So you can... Really?
 She's great.
 Um, we actually...
 That was so much faith in you. You're going to have to hang out.
 The last time I knocked it over. It's all over me.
 But I think you have the synthetic data sets.
 So they're not a wheel of it.
 Oh, they're locked, I think.
 So synthetic data sets, then there's the engine that just has to be hard coded and mapped to like whatever data we provide, which is super quick and dirty.
 And then there's like the user interface.
 I'm just wondering, I just want to be okay.
 Maybe we just build our own. I don't know. I mean, like I'll take care of that. Like I, I'll decide like whether...
 [remarks about the sponsor removed]
 I mean, to be honest, like standard, senpai, discrete event simulation stuff, there's a lot of open source models as is.
 And so I don't think it's like a huge deal, especially for hard coding stuff.
 So like, honestly, a lot of the valuable IP we developed is like those translators that are able to understand different kinds of data and maps.
 Yeah, which is pretty straightforward.
 But yeah, and then I think the user interface and then I guess how they connect.
 So like for the demo, like being able to pipe in a question and have it design a statistical experiment and run that on the digital twin.
 Gotcha.
 It would be cool to have like a mock like hospital to show with like some sort of big HR software or some sort of like these different data sources mocked.
 Yeah, just to demonstrate like where they come from.
 Just to show like, hey, I can just drop this into this organization.
 In terms of the resources, we can fake his like, foreign operator.
 Yeah.
 Okay, what else?
 We have public data sets.
 We need to fake them.
 So we have those, whether we want to use them or not.
 We can we need to simulate like HR.
 I think it'd be cool to simulate logistics and supply chain.
 And then like staffing and scheduling, and then it would be cool to simulate like EHR.
 Although I think we stay very lightweight because that can get really nasty pretty quick.
 It would be cool also to like, this wouldn't be too hard, but just throw together like a kind of implementation agent that can, you know,
 because that was one of the things we mentioned, like, hey, we just have like agents integrate the system for you into whatever existing systems they have.
 That wouldn't be a hard thing to make the hard thing to make about that would be the system that it would be integrating with.
 But that's a harder thing to demo without creating the bigger picture.
 So the three things we're simulating, the HR processes, logistics and supply chain.
 Yeah. And then obviously, like, if we want to use it, it's okay. But for sure, like his product.
 So then the actual data sets that we'll use are what do they just need to have what type of data we're using logistics data?
 Yeah, I mean, honestly, you could probably do a quick web search to say, like, hey, like, what does logging look like for logistics software, HR software?
 Like, what kind of data can we pull out? And then, again, because we're hard coding out, like, we can literally just make it work.
 Yeah, that's true. But I think it'd be it'd be it'd be good to be somewhat accurate reality.
 So I think it'd be I think one thing we could do to sell this is you we could do some research on like the top brands, whether it be like bamboo, HR, like other ones that are like big names in the space and show like, hey, like, it would be integrated.
 What type of data do we actually know? Right? Because like, say we're not going to take, like, we can just ignore all the computer vision stuff and just pull out what the engine would actually take at this point.
 And then hard code that question how so like, they seem very different. So having that data from my arm system doesn't seem very valuable if you're asking your logistics question.
 So how do we show the connection between not only does integrate with his hardware, but also your information system?
 Yeah, it's a good question. And I think truthfully, like the real answer is they are related to some extent.
 And the small relation is what's really what's what people miss. And that's the value of the system like this is like, yeah, when you're thinking about supply chain delivery, like, you would never think to check computer vision for the operating room,
 because you're just going to go check the supply room. But using data that's collected from that, like, you might have small adjustments to that, which over an 18 month period saves you x dollars or something like that.
 The potential automation just goes up, like what did you because honestly, it's really easy to launch a cloud agent into, for example, just one piece of data, like, hey, we're trying to figure out how much gauze to order.
 But the value is like, Claude can't simulate 10 billion iterations across thousands of interacting pieces in the same way that a rust engine can.
 I don't know. I mean, that's just because he hasn't given us any data. And we don't have a lot of information on his products.
 We're probably just going to have to kind of figure out like, yeah, what kind of data code you pull on computer vision.
 So say, yeah, I'll figure that out, actually.
 And I think it needs to be creative. I think, yeah, be creative. Assume like we have the best sensors of all time, you know, that can like detect the optimist.
 Yeah, be very optimistic because this guy definitely is about the future of his business.
 I wonder why you think about you.
 I think these guys, the guys who are organizing this, they just never moved into him.
 Oh, really?
 Well, you know, most, I mean.
 Okay. Isn't it interesting, huh?
 Isn't that how they just found this guy?
 So my friend Addison, he did like his own personal network to San Francisco and stumbled across this guy in his startup and got in contact.
 And he was actually going to go out for as like an intern for the startup.
 And then because of that connection, this company is sponsored.
 So sick.
 Looks cool.
 To a 20.
 Here's a couple other things.
 Twin.
 We can call it Twinitm.
 Infinite application.
 20.
 I like it.
 In 20D.
 In 20D.
 In 20D.
 All right, I'm going to stop recording.
```

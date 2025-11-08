import { postQueries, userQueries, type User } from "@/util/databaseD1";
import Link from "next/link";
import Image from "next/image";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default async function Home() {
  const publishedPosts = await postQueries.getPublished.all();
  const user = (await userQueries.get.get()) as User | undefined;

  return (
    <div className="min-h-screen">
      <div className="max-w-6xl mx-auto p-4 md:p-8">
        {/* Header */}
        <header className="text-center mb-12">
          <h1 className="text-5xl font-bold mb-4">
            {user?.display_name || "Video Feed"}
          </h1>
          <p className="text-xl text-muted-foreground mb-6">
            {user?.bio || "YouTube videos on the fediverse"}
          </p>
        </header>

        {/* Videos Grid */}
        {publishedPosts.length === 0 ? (
          <Card className="text-center py-16">
            <CardContent className="pt-6">
              <p className="text-xl text-muted-foreground">
                No videos yet. Check back soon!
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {publishedPosts.map((row) => {
              const data = row as Record<string, string | number | null>;
              return (
                <Card
                  key={data.id as number}
                  className="overflow-hidden hover:shadow-lg hover:shadow-primary/20 hover:border-primary/50 transition-all group"
                >
                  <Link href={`/watch/${data.video_id}`}>
                    {data.thumbnail_url && (
                      <div className="aspect-video overflow-hidden bg-secondary">
                        <Image
                          src={data.thumbnail_url as string}
                          alt={data.title as string}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          width={160}
                          height={96}
                        />
                      </div>
                    )}
                    <CardHeader>
                      <CardTitle className="line-clamp-2">
                        {data.title}
                      </CardTitle>
                      {data.description && (
                        <CardDescription className="line-clamp-2">
                          {data.description}
                        </CardDescription>
                      )}
                    </CardHeader>
                    {data.published_at && (
                      <CardFooter>
                        <Badge variant="secondary">
                          {new Date(
                            data.published_at as string,
                          ).toLocaleDateString()}
                        </Badge>
                      </CardFooter>
                    )}
                  </Link>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
